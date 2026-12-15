/**
 * shadow-equivalence.mjs — equivalenza in ombra (U-02, P3).
 *
 * Confronta il sito costruito dallo snapshot (A, artifact `site-from-snapshot`)
 * con il deploy di produzione **dello stesso commit** (B, artifact
 * `github-pages`). Accordo scritto su platform-prototype#4 (commenti
 * 7455175048 e 7455966383): in ombra non si pretende l'identità byte per byte
 * con un deploy alimentato da dati live di un'altra run; il confronto byte per
 * byte resta per il cutover, sullo stesso snapshot.
 *
 * Cinque livelli:
 *   1. inventario dei path logici (hash dei contenuti tolto dai nomi);
 *      ammessi solo `_snapshot.json` in A e `CNAME` in B — bloccante;
 *   2. struttura di ogni pagina: titoli h1–h4, landmark e sezioni con id, link
 *      interni, file registrati — bloccante;
 *   3. testo renderizzato, con le sole regole puntuali R-T1/R-T2/R-T3 e
 *      l'eccezione del footer di Observable Framework, ognuna limitata
 *      all'elemento HTML previsto e verificata sul valore atteso — bloccante;
 *   4. integrità: ogni file dati di A uguale (sha256) all'indice dello
 *      snapshot, o al file versionato del commit — bloccante;
 *   5. dati di A contro B (D0 identico, D1 solo ordine, D2 sola precisione,
 *      D3 valori diversi), con l'attribuzione della differenza:
 *      - stesse sorgenti e stesso codice, deploy rigenerato: D1/D2 sono una
 *        **regressione di determinismo** (FAIL);
 *      - run diverse (sorgenti diverse, o deploy servito dalla sua cache):
 *        D1/D2 sono variazione legittima, segnalata;
 *      - D3 ammesso solo se **spiegato** dalle regole concordate (metadato
 *        diverso solo nei tempi; file rigenerato nel deploy con `last_run`
 *        diverso nel registry del deploy, con registry verificato);
 *      - file rigenerato nel deploy con valori diversi a parità di sorgenti:
 *        FAIL, così la cache non maschera una regressione;
 *      - D3 servito dalla cache del deploy (decisione di Gabri, commento
 *        7463306796): ammesso solo con `[using stale]` per quel loader nel log
 *        del deploy, forma JSON identica e marcatura «dato di un'altra run»;
 *        `--accept-cache-provenance` spento di default, acceso solo nelle run
 *        in ombra (`--mode shadow`) e dichiarato nel report. Il registry non si
 *        usa per spiegare i file da cache, e un loader servito dalla cache non
 *        conta come loader verificato;
 *      - tutto il resto è **non attribuibile** (FAIL).
 *
 * Tempi del registry e del catalogo confrontati alla precisione del
 * microsecondo sulle stringhe grezze degli artifact, mai troncati ai ms.
 *
 * Esiti: PASS, FAIL, INCONCLUSIVO-esterno o INCONCLUSIVO-interno. Solo PASS è
 * tecnicamente verde.
 *
 *   node scripts/shadow-equivalence.mjs compare --snapshot-dist A --deploy-dist B
 *        --index INDEX.json --repo DIR [--registry-deploy TOPIC_INDEX.json]
 *        [--deploy-loaders STATI.json] [--deploy-status STATO]
 *        [--mode shadow --accept-cache-provenance] [--report OUT.json] [--summary OUT.md]
 *   node scripts/shadow-equivalence.mjs deploy-run RUNS.json        → {status, run_id, created_at}
 *   node scripts/shadow-equivalence.mjs artifact-state ARTIFACTS.json → ok | scaduto | assente
 *   node scripts/shadow-equivalence.mjs deploy-loaders LOG            → {loader: fresh|stale|missing}
 *   node scripts/shadow-equivalence.mjs series REGISTRO.json          → «X verdi, N sospese, K pendenti»
 *
 * Nessuna rete: legge solo file locali (il workflow scarica artifact e log).
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const OUTCOMES = Object.freeze({
  PASS: "PASS", FAIL: "FAIL", EXTERNAL: "INCONCLUSIVO-esterno", INTERNAL: "INCONCLUSIVO-interno",
});

/** Cause di un confronto non eseguibile: esterne (sospendono) o nostre (azzerano). */
export const DEPLOY_STATUS = Object.freeze({
  ok: null,
  scaduto: OUTCOMES.EXTERNAL,
  "artifact-assente": OUTCOMES.EXTERNAL,
  "deploy-fallito": OUTCOMES.EXTERNAL,
  "guasto-github": OUTCOMES.EXTERNAL,
  "commit-diverso": OUTCOMES.INTERNAL,
  "errore-job": OUTCOMES.INTERNAL,
});

const HASHED = /\.([0-9a-f]{8})(\.[A-Za-z0-9]+)$/;
const ONLY_A = new Set(["_snapshot.json"]);
const ONLY_B = new Set(["CNAME"]);
const META_FILES = new Set(["catalog", "themes", "cards", "projects"]);
const TIME_KEYS = new Set(["generated_at", "updated_at"]);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

/** Path logico: senza l'hash di contenuto (`farmacie.2721c7a1.json` → `farmacie.json`). */
export function logical(rel) {
  return rel.replace(HASHED, "$2");
}

function walk(dir, base = dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else out.push(relative(base, full).split(sep).join("/"));
  }
  return out;
}

/** Mappa path logico → path reale. Due file con lo stesso nome logico sono un errore. */
export function inventory(dir) {
  const map = new Map();
  const duplicates = [];
  for (const rel of walk(dir)) {
    const key = logical(rel);
    if (map.has(key)) duplicates.push(key);
    map.set(key, rel);
  }
  return { map, duplicates };
}

// ── 1. Inventario ───────────────────────────────────────────────────────────

export function compareInventory(a, b) {
  const errors = [];
  for (const key of a.duplicates) errors.push(`inventario: nome logico duplicato in A: ${key}`);
  for (const key of b.duplicates) errors.push(`inventario: nome logico duplicato in B: ${key}`);
  for (const key of a.map.keys()) if (!b.map.has(key) && !ONLY_A.has(key)) errors.push(`inventario: solo in A: ${key}`);
  for (const key of b.map.keys()) if (!a.map.has(key) && !ONLY_B.has(key)) errors.push(`inventario: solo in B: ${key}`);
  return errors;
}

// ── 2. Struttura ────────────────────────────────────────────────────────────

const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g;
const ATTR = (name) => new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`);

function stripScripts(html) {
  return html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "");
}

function decode(text) {
  return text.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&#x27;/g, "'");
}

/** Schema della pagina: elenco ordinato di elementi strutturali e file registrati. */
export function outline(html) {
  const items = [];
  const files = [...html.matchAll(/registerFile\(("(?:[^"\\]|\\.)*")/g)].map((m) => logical(JSON.parse(m[1]))).sort();
  const body = stripScripts(html);
  for (const match of body.matchAll(/<(h[1-4])\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    items.push({ at: match.index, item: `${match[1].toLowerCase()}:${decode(match[2].replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim()}` });
  }
  for (const match of body.matchAll(TAG)) {
    const [, closing, name, attrs] = match;
    if (closing) continue;
    const tag = name.toLowerCase();
    const id = (ATTR("id").exec(attrs) || [])[1];
    if (["main", "nav", "header", "footer", "aside", "section"].includes(tag) || (id && ["div", "h2", "h3"].includes(tag))) {
      items.push({ at: match.index, item: `${tag}#${id || ""}` });
    }
    if (tag === "a") {
      const href = (ATTR("href").exec(attrs) || [])[1] || "";
      if (href.startsWith("/") || href.startsWith("./") || href.startsWith("../")) items.push({ at: match.index, item: `a:${logical(href)}` });
    }
  }
  return { items: items.sort((x, y) => x.at - y.at).map((x) => x.item), files };
}

// ── 3. Testo, con le regole R-T1/R-T2/R-T3 ──────────────────────────────────

/**
 * Normalizza solo le differenze ammesse, sull'HTML e solo nell'elemento
 * previsto, verificando il valore atteso. Testo simile altrove resta com'è.
 *  - footer di Observable Framework (eccezione di §9): `<a title="…">` solo
 *    dentro `<footer id="observablehq-footer">`;
 *  - R-T2 (`scripts/shell.mjs:491`): `<span class="dcl-foot-snapshot">` con
 *    lo SHA installato, ammesso solo in A;
 *  - R-T1 (`scripts/shell.mjs:502`): `<p class="dcl-foot-meta">Catalogo
 *    aggiornato al DATA · …`, con la data del catalogo dello stesso build;
 *  - R-T3 (`scripts/frames.mjs:71`): `<dt>Aggiornamento</dt><dd
 *    class="is-mono">DATA</dd>`, con la data del catalogo dello stesso build.
 */
const HTML_LANG = /<html\b[^>]*\blang="([^"]+)"/i;
const escapeRegExp = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Lingua della pagina: `en` se `lang` (o l'attributo `lang` di `<html>`)
 *  inizia con `en`, altrimenti italiano. */
function pageLangOf(html, lang) {
  const raw = String(lang ?? HTML_LANG.exec(html)?.[1] ?? "it");
  return /^en\b/i.test(raw) ? "en" : "it";
}

export function normalizeHtml(html, { catalogDate, snapshotSha = null, lang = null }) {
  const pageLang = pageLangOf(html, lang);
  let out = html.replace(/<footer id="observablehq-footer">[\s\S]*?<\/footer>/g,
    (footer) => footer.replace(/<a title="[0-9T:.-]+">[^<]*<\/a>/g, ""));
  if (snapshotSha) {
    const short = snapshotSha.slice(0, 7);
    // R-T2: il blocco esiste solo in A e la sua forma dipende dalla lingua
    // della pagina (U-05): etichetta, aria-label e testo della nuova scheda
    // devono essere della stessa lingua, e href/target/title/SHA sono esatti.
    const label = pageLang === "en" ? "Data snapshot" : "Snapshot dei dati";
    const tab = pageLang === "en" ? "opens in a new tab" : "si apre in una nuova scheda";
    const href = `https://github.com/dataciviclab/data-explorer/tree/${snapshotSha}`;
    out = out.replace(new RegExp(
      `<br><span class="dcl-foot-snapshot">${escapeRegExp(label)} `
      + `<a href="${escapeRegExp(href)}" target="_blank" rel="noopener noreferrer" title="${escapeRegExp(snapshotSha)}" `
      + `aria-label="${escapeRegExp(label)} ${escapeRegExp(short)} \\(${escapeRegExp(tab)}\\)">${escapeRegExp(short)}</a></span>`, "g"), "");
  }
  if (catalogDate && DATE.test(catalogDate)) {
    // R-T1: anche la riga del catalogo cambia etichetta con la lingua (U-05).
    const meta = pageLang === "en" ? "Catalogue updated as of" : "Catalogo aggiornato al";
    out = out.replace(new RegExp(
      `<p class="dcl-foot-meta">${escapeRegExp(meta)} ${catalogDate} · `, "g"),
      (match) => match.replace(catalogDate, "«R-T1»"));
    out = out.replace(new RegExp(`<dt>Aggiornamento</dt><dd class="is-mono">${catalogDate}</dd>`, "g"),
      '<dt>Aggiornamento</dt><dd class="is-mono">«R-T3»</dd>');
  }
  return out;
}

/** Testo della pagina, riga per riga, dopo la normalizzazione ammessa. */
export function pageText(html, options) {
  return decode(stripScripts(normalizeHtml(html, options)).replace(/<[^>]+>/g, "\n"))
    .split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function firstDifference(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) return { index: i, a: a[i] ?? "(fine)", b: b[i] ?? "(fine)" };
  return null;
}

// ── 5. Dati: classi e attribuzione ──────────────────────────────────────────

function canonical(value, digits = null) {
  if (Array.isArray(value)) {
    return value.map((v) => canonical(v, digits)).map((v) => [JSON.stringify(v), v])
      .sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((x) => x[1]);
  }
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((k) => [k, canonical(value[k], digits)]));
  }
  if (typeof value === "number" && digits) return Number(value.toPrecision(digits));
  return value;
}

/** Forma del JSON: chiavi e tipi, senza i valori (le liste per unione degli elementi). */
export function shape(value) {
  if (Array.isArray(value)) {
    const kinds = [...new Set(value.map((v) => JSON.stringify(shape(v))))].sort();
    return ["list", kinds.length <= 1 ? (kinds[0] ? JSON.parse(kinds[0]) : null) : "misto"];
  }
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((k) => [k, shape(value[k])]));
  return value === null ? "null" : typeof value;
}

function withoutTimes(value) {
  if (Array.isArray(value)) return value.map(withoutTimes);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !TIME_KEYS.has(k)).map(([k, v]) => [k, withoutTimes(v)]));
  }
  return value;
}

/** Classe della differenza tra due file dati con lo stesso nome logico. */
export function classify(a, b) {
  if (same(a, b)) return "D0";
  if (same(canonical(a), canonical(b))) return "D1";
  if (same(canonical(a, 6), canonical(b, 6))) return "D2";
  return "D3";
}

/**
 * Istante ISO 8601 in nanosecondi (BigInt), senza passare da `Date`, che
 * tronca ai millisecondi: `…57:10.835487` e `…57:10.835000` sono diversi.
 * Senza fuso vale UTC (come i registry). Oltre i nanosecondi, o formato non
 * riconosciuto: null (illeggibile, quindi non attribuibile).
 */
const ISO = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:?\d{2})?$/;
export function instant(value) {
  const match = typeof value === "string" ? ISO.exec(value.trim()) : null;
  if (!match) return null;
  const zone = !match[3] || match[3] === "Z" ? "Z" : match[3].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  const seconds = Date.parse(`${match[1]}${zone}`);
  if (Number.isNaN(seconds)) return null;
  return BigInt(seconds) * 1000000n + BigInt((match[2] ?? "").padEnd(9, "0"));
}

/** Cifre decimali dichiarate nella stringa (precisione), o null se illeggibile. */
export function precision(value) {
  const match = typeof value === "string" ? ISO.exec(value.trim()) : null;
  return match ? (match[2] ?? "").length : null;
}

/**
 * Due istanti sono lo stesso? Confronto alla precisione più bassa delle due
 * stringhe (decisione di Gabri, commento 7465686231):
 * - diversi già a quella precisione → false (sicuramente diversi);
 * - uguali e con la stessa precisione → true;
 * - uguali ma con precisioni diverse (es. un indice precedente riformattato
 *   ai secondi contro un registry ai microsecondi) → null: non confrontabile,
 *   quindi mai «sorgenti aggiornate».
 */
export function sameInstant(x, y) {
  const a = instant(x);
  const b = instant(y);
  if (a === null || b === null) return null;
  const da = precision(x);
  const db = precision(y);
  const unit = 10n ** BigInt(9 - Math.min(da, db));
  if (a / unit !== b / unit) return false;
  return da === db ? true : null;
}

const REF = (ref) => new RegExp(`(?<![A-Za-z0-9_-])${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_-])`);
const time = (value) => {
  if (typeof value !== "string" || !value) return NaN;
  return Date.parse(/Z|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
};

function flatDatasets(registry) {
  const ds = registry?.datasets ?? [];
  return Array.isArray(ds) ? ds : Object.values(ds).flat();
}

/**
 * Il registry recuperato a posteriori è quello del deploy? Lo è se il suo
 * `generated_at` coincide con `updated_at` del `catalog.json` pubblicato dal
 * deploy (il catalogo porta la data del registry da cui è stato costruito).
 * Altrimenti l'attribuzione via registry non è verificata e non si usa.
 */
export function registryAttribution(registryDeploy, catalogDeploy) {
  if (!registryDeploy) return { verified: false, why: "registry del deploy non disponibile" };
  // Stringhe grezze dei due artifact, al microsecondo: troncare ai ms darebbe falsi esiti.
  if (instant(registryDeploy.generated_at) === null || instant(catalogDeploy?.updated_at) === null) {
    return { verified: false, why: "date del registry o del catalogo del deploy illeggibili" };
  }
  const outcome = sameInstant(registryDeploy.generated_at, catalogDeploy.updated_at);
  if (outcome === true) return { verified: true, why: "registry uguale a quello del catalogo del deploy" };
  if (outcome === null) {
    return { verified: false, why: `precisione non confrontabile tra registry (${registryDeploy.generated_at}) e catalogo del deploy (${catalogDeploy.updated_at})` };
  }
  return { verified: false, why: `registry recuperato (${registryDeploy.generated_at}) diverso da quello del deploy (${catalogDeploy.updated_at})` };
}

/** Le sorgenti del file sono le stesse nei due build? true, false o null (non attribuibile). */
export function sameSources(name, { indexEntry, loaderText, registryDeploy, attribution }) {
  if (!attribution?.verified) return null;
  const snapshotAt = indexEntry?.source_updated_at;
  if (instant(snapshotAt) === null) return null;
  // null anche quando le precisioni non sono confrontabili (indici precedenti).
  if (META_FILES.has(name)) return sameInstant(registryDeploy.generated_at, snapshotAt);
  if (!loaderText) return null;
  const runs = flatDatasets(registryDeploy)
    .filter((d) => [d.slug, d.url_slug].filter(Boolean).some((ref) => REF(ref).test(loaderText)))
    .map((d) => d.last_run?.at);
  if (!runs.length || runs.some((at) => instant(at) === null)) return null;
  const latest = runs.reduce((x, y) => (instant(y) > instant(x) ? y : x));
  return sameInstant(latest, snapshotAt);
}

/** Marcatura dei file serviti dalla cache del deploy (decisione di Gabri, 7463306796). */
export const OTHER_RUN = "dato di un'altra run";

/**
 * Attribuzione di una differenza D1/D2/D3.
 * Esiti: `ok` (ammessa), `regressione` (FAIL), `cache` (D3 servito dalla
 * cache del deploy, con evidenza `[using stale]`: ammesso solo in ombra con
 * `--accept-cache-provenance`), `non-attribuibile` (FAIL).
 *
 * Il registry spiega solo file **rigenerati** nel deploy (`fresh` nel log):
 * per un file da cache non dice nulla, e senza evidenza nel log non si sa se
 * il file sia stato rigenerato.
 */
export function attribute(kind, name, a, b, context) {
  const state = context.deployLoaderState ?? null;
  const regenerated = state === "fresh" || META_FILES.has(name);
  const sources = regenerated ? sameSources(name, context) : null;
  if (kind === "D1" || kind === "D2") {
    if (state === "stale") return { verdict: "ok", why: `run diverse: il deploy ha servito il file dalla sua cache (${OTHER_RUN})`, provenance: OTHER_RUN };
    if (sources === false) return { verdict: "ok", why: "run diverse: sorgenti aggiornate tra i due build (registry del deploy verificato)" };
    if (sources === true) {
      return { verdict: "regressione", why: "stesse sorgenti e stesso commit, rigenerato in entrambi: regressione di determinismo" };
    }
    return { verdict: "non-attribuibile", why: "non è possibile stabilire se le due run avessero le stesse sorgenti" };
  }
  // D3
  if (META_FILES.has(name) && same(withoutTimes(a), withoutTimes(b))) {
    return { verdict: "ok", why: "metadato rigenerato: diverso solo in generated_at/updated_at" };
  }
  if (state === "stale") {
    return { verdict: "cache", why: `[using stale] nel log del deploy per questo loader, forma JSON identica: ${OTHER_RUN}`, provenance: OTHER_RUN };
  }
  if (!META_FILES.has(name) && sources === false) {
    return { verdict: "ok", why: "rigenerato nel deploy da sorgenti aggiornate (registry del deploy verificato)" };
  }
  if (!META_FILES.has(name) && sources === true) {
    return { verdict: "regressione", why: "rigenerato nel deploy con valori diversi a parità di sorgenti" };
  }
  if (!META_FILES.has(name) && state !== "fresh") {
    return { verdict: "non-attribuibile", why: "nessuna evidenza nel log del deploy ([using stale] o rigenerazione) per questo loader" };
  }
  return { verdict: "non-attribuibile", why: META_FILES.has(name) ? "metadato diverso oltre generated_at/updated_at" : "differenza non spiegata dalle regole concordate" };
}

// ── Confronto completo ──────────────────────────────────────────────────────

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf-8"));
}

function catalogOf(dir, inv) {
  const rel = inv.map.get("_file/data/catalog.json");
  return rel ? readJson(join(dir, rel)) : null;
}

/** Nome dell'artefatto dello snapshot per un file `_file/data/<nome>.json`. */
function indexPath(name) {
  if (name === "cards") return "cards/cards.json";
  if (name === "projects") return "projects/projects.json";
  return `data/${name}.json`;
}

export function compare({ snapshotDist, deployDist, index, repo, registryDeploy = null, deployStatus = "ok",
  deployLoaders = null, acceptCacheProvenance = false, mode = null }) {
  const report = {
    outcome: null, levels: {}, differences: [], variations: [], explained: [], cache: [],
    loaders: { verified: [], from_cache: [], no_evidence: [] },
    inputs: { snapshot: index?.snapshot_id ?? null, deploy_status: deployStatus, mode,
      accept_cache_provenance: acceptCacheProvenance },
  };
  if (acceptCacheProvenance && mode !== "shadow") {
    report.outcome = OUTCOMES.INTERNAL;
    report.differences.push("--accept-cache-provenance ammesso solo nelle run in ombra (--mode shadow)");
    return report;
  }
  if (!(deployStatus in DEPLOY_STATUS)) {
    report.outcome = OUTCOMES.INTERNAL;
    report.differences.push(`stato del deploy non riconosciuto: ${deployStatus}`);
    return report;
  }
  if (DEPLOY_STATUS[deployStatus]) {
    report.outcome = DEPLOY_STATUS[deployStatus];
    report.differences.push(`confronto non eseguibile: deploy ${deployStatus}`);
    return report;
  }
  for (const [label, path] of [["A", snapshotDist], ["B", deployDist]]) {
    if (!path || !existsSync(path)) {
      report.outcome = OUTCOMES.INTERNAL;
      report.differences.push(`artifact ${label} assente: ${path}`);
      return report;
    }
  }
  if (!index) {
    report.outcome = OUTCOMES.INTERNAL;
    report.differences.push("indice dello snapshot assente");
    return report;
  }
  const a = inventory(snapshotDist);
  const b = inventory(deployDist);
  const fail = (level, message) => {
    report.levels[level] = "FAIL";
    report.differences.push(message);
  };

  // 1. inventario
  report.levels.inventario = "PASS";
  for (const message of compareInventory(a, b)) fail("inventario", message);

  // 2–3. struttura e testo
  const catalogA = catalogOf(snapshotDist, a);
  const catalogB = catalogOf(deployDist, b);
  const dateA = String(catalogA?.updated_at || "").slice(0, 10) || null;
  const dateB = String(catalogB?.updated_at || "").slice(0, 10) || null;
  const snapshotSha = (() => {
    const rel = a.map.get("_snapshot.json");
    return rel ? readJson(join(snapshotDist, rel)).sha : null;
  })();
  report.levels.struttura = "PASS";
  report.levels.testo = "PASS";
  let pages = 0;
  for (const [key, relA] of a.map) {
    if (!key.endsWith(".html") || !b.map.has(key)) continue;
    pages += 1;
    const htmlA = readFileSync(join(snapshotDist, relA), "utf-8");
    const htmlB = readFileSync(join(deployDist, b.map.get(key)), "utf-8");
    const oa = outline(htmlA);
    const ob = outline(htmlB);
    if (!same(oa, ob)) {
      const where = firstDifference(oa.items, ob.items) || { a: oa.files.join(","), b: ob.files.join(",") };
      fail("struttura", `struttura: ${key}: ${where.a} ≠ ${where.b}`);
    }
    // Lingua della pagina: `/en/…` è inglese, tutto il resto italiano (U-05).
    const lang = key.startsWith("en/") ? "en" : "it";
    const ta = pageText(htmlA, { catalogDate: dateA, snapshotSha, lang });
    const tb = pageText(htmlB, { catalogDate: dateB, lang });
    const diff = firstDifference(ta, tb);
    if (diff) fail("testo", `testo: ${key}, riga ${diff.index + 1}: «${String(diff.a).slice(0, 80)}» ≠ «${String(diff.b).slice(0, 80)}»`);
  }
  report.pages = pages;

  // 4. integrità rispetto allo snapshot e ai file versionati
  report.levels.integrita = "PASS";
  const entries = new Map((index.files ?? []).map((f) => [f.path, f]));
  const dataFiles = [...a.map.keys()].filter((k) => k.startsWith("_file/data/") && k.endsWith(".json"));
  for (const key of dataFiles) {
    const name = key.slice("_file/data/".length, -".json".length);
    const bytes = readFileSync(join(snapshotDist, a.map.get(key)));
    const entry = entries.get(indexPath(name));
    if (entry) {
      if (sha256(bytes) !== entry.sha256) fail("integrita", `integrità: ${key} diverso dall'indice dello snapshot`);
      continue;
    }
    const versioned = join(repo, "src", "data", `${name}.json`);
    if (!existsSync(versioned)) fail("integrita", `integrità: ${key} né nello snapshot né versionato nel commit`);
    else if (sha256(readFileSync(versioned)) !== sha256(bytes)) fail("integrita", `integrità: ${key} diverso dal file versionato`);
  }

  // 5. dati contro il deploy, con attribuzione
  report.levels.dati = "PASS";
  const attribution = registryAttribution(registryDeploy, catalogB);
  report.registry_attribution = attribution;
  const classes = { D0: 0, D1: 0, D2: 0, D3: 0 };
  for (const key of dataFiles) {
    if (!b.map.has(key)) continue;
    const name = key.slice("_file/data/".length, -".json".length);
    const va = readJson(join(snapshotDist, a.map.get(key)));
    const vb = readJson(join(deployDist, b.map.get(key)));
    // Loader verificati: solo quelli rigenerati nel deploy. Un file servito
    // dalla cache non dice nulla sul nuovo output, anche se identico (D0).
    if (!META_FILES.has(name) && existsSync(join(repo, "src", "data", `${name}.json.py`))) {
      const state = deployLoaders?.[name] ?? null;
      const bucket = state === "fresh" ? "verified" : state === "stale" ? "from_cache" : "no_evidence";
      report.loaders[bucket].push(name);
    }
    const kind = classify(va, vb);
    classes[kind] += 1;
    if (kind === "D0") continue;
    if (!same(shape(va), shape(vb))) {
      fail("dati", `dati: ${key}: forma JSON diversa (chiavi o tipi)`);
      continue;
    }
    const loader = join(repo, "src", "data", `${name}.json.py`);
    const verdict = attribute(kind, name, va, vb, {
      indexEntry: entries.get(indexPath(name)),
      loaderText: existsSync(loader) ? readFileSync(loader, "utf-8") : null,
      registryDeploy,
      attribution,
      deployLoaderState: deployLoaders?.[name] ?? null,
    });
    const item = { file: key, class: kind, why: verdict.why, ...(verdict.provenance ? { provenance: verdict.provenance } : {}) };
    if (verdict.verdict === "ok") (kind === "D3" ? report.explained : report.variations).push(item);
    else if (verdict.verdict === "cache") {
      report.cache.push(item);
      if (!acceptCacheProvenance) fail("dati", `dati: ${key}: ${kind} servito dalla cache del deploy (${OTHER_RUN}): ammesso solo in ombra con --accept-cache-provenance`);
    } else fail("dati", `dati: ${key}: ${kind} ${verdict.verdict === "regressione" ? "regressione di determinismo" : "non attribuibile"} (${verdict.why})`);
  }
  report.classes = classes;
  report.outcome = Object.values(report.levels).every((v) => v === "PASS") ? OUTCOMES.PASS : OUTCOMES.FAIL;
  return report;
}

// ── Ingressi del workflow (tutti testabili offline) ─────────────────────────

/** Deploy riuscito dello stesso commit, dall'elenco `actions/workflows/deploy.yml/runs?head_sha=`. */
export function deployRun(runsDoc) {
  const runs = Array.isArray(runsDoc?.workflow_runs) ? runsDoc.workflow_runs : null;
  if (!runs) return { status: "errore-job", run_id: null, created_at: null };
  const ok = runs.filter((r) => r.conclusion === "success").sort((x, y) => time(y.created_at) - time(x.created_at))[0];
  if (ok) return { status: "ok", run_id: ok.id, created_at: ok.created_at };
  return { status: runs.length ? "deploy-fallito" : "commit-diverso", run_id: null, created_at: null };
}

/** Stato dell'artifact `github-pages` di un run: ok, scaduto o assente. */
export function artifactState(artifactsDoc) {
  const list = Array.isArray(artifactsDoc?.artifacts) ? artifactsDoc.artifacts : [];
  const pages = list.find((item) => item.name === "github-pages");
  if (!pages) return "assente";
  return pages.expired === true ? "scaduto" : pages.expired === false ? "ok" : "assente";
}

/** Stato di ogni loader nel log del deploy (codici colore ANSI tolti). */
// Codici colore ANSI: con il byte ESC (log grezzo) oppure con la notazione caret
// `^[` che `gh run view --log` scrive dalla versione con asciisanitizer
// (gh 2.106 sul runner del ciclo 1: `^[[90m[fresh] ^[[39m`). Senza questa forma
// il parser non trovava nessun loader (ciclo 1, report con 56 «senza evidenza»).
const ANSI = /(?:\x1B|\^\[)\[[0-9;]*m/g;

export function deployLoaders(log) {
  const clean = log.replace(ANSI, "");
  const out = {};
  for (const match of clean.matchAll(/load \/data\/([a-z0-9-]+)\.json → \[(using stale|fresh|missing)\]/g)) {
    out[match[1]] = match[2] === "using stale" ? "stale" : match[2];
  }
  return out;
}

// ── Serie dell'ombra ────────────────────────────────────────────────────────

const REQUIRED = ["id", "date", "technical", "p5", "data_changed", "regenerated"];
const SUSPENSIONS = new Set([OUTCOMES.EXTERNAL, "SOSPESA-fonte"]);
const TECHNICAL = new Set([OUTCOMES.PASS, OUTCOMES.FAIL, OUTCOMES.INTERNAL, ...SUSPENSIONS]);
const P5 = new Set(["verde", "pendente", "oltre-soglia", "oltre-tetto"]);
/**
 * Vocabolario chiuso delle sospensioni (decisione di Gabri, 7465686231),
 * validato: un valore fuori elenco rende il registro non valido.
 * Le cause esterne sono gli stati esterni di DEPLOY_STATUS.
 */
export const EXTERNAL_CAUSES = Object.freeze(Object.keys(DEPLOY_STATUS).filter((k) => DEPLOY_STATUS[k] === OUTCOMES.EXTERNAL));
export const SOURCE_CAUSES = Object.freeze(["fonte-non-fresca", "fonte-non-disponibile"]);
export const OBJECT_CLASSES = Object.freeze(["artifact-deploy", "log-deploy", "run-deploy", "registry", "github"]);

/**
 * Conteggio della serie dell'ombra (accordi P3/P5 su platform-prototype#4).
 * Ogni record: `id` (run_id), `date` (ISO), `technical` (PASS | FAIL |
 * INCONCLUSIVO-esterno | INCONCLUSIVO-interno | SOSPESA-fonte), `p5` (verde |
 * pendente | oltre-soglia | oltre-tetto), `data_changed` (booleano),
 * `regenerated` (loader rigenerati nel deploy e verificati, cioè
 * `report.loaders.verified` del confronto: i loader serviti dalla cache non
 * contano), e per le sospensioni `cause` e `source` (es. «deploy-scaduto»,
 * «acb_topic_index»); per gli INCONCLUSIVO esterni anche `object_class`
 * (es. «artifact-deploy»). `cause` e `object_class` hanno un vocabolario
 * chiuso: EXTERNAL_CAUSES o SOURCE_CAUSES, OBJECT_CLASSES.
 *
 * Il registro non valido (campi mancanti o del tipo sbagliato, `id` che non è
 * un run_id intero positivo o è duplicato, valori sconosciuti, ordine non
 * cronologico) non produce conteggi: `valid` falso.
 * Due sospensioni consecutive **della stessa sorgente** fermano la serie
 * (decisione di Gabri, 7463306796); sospensioni di sorgenti diverse non la
 * fermano. La sorgente di un INCONCLUSIVO esterno è **causa + classe di
 * oggetto**, non l'id specifico: due artifact scaduti di seguito, con id
 * diversi, fermano la serie. Per SOSPESA-fonte è la fonte (`source`).
 * Chiusura (decisione 14/12/2026, platform-prototype#4): la **fase ombra** si
 * chiude al **primo** ciclo con `technical: PASS`, `p5: verde` e consuntivo nel
 * registro — non a una serie di 7. `complete` è vero con almeno `target` verdi
 * (predefinito 1), nessuna pendente, nessuna sospensione che fermi la serie.
 * Con `target = 1` la finestra non è vincolante (`withinWindow` vero anche con
 * verdi distanti); `windowDays` vale per le serie con `target` maggiore di 1.
 * Le evidenze «verde a dati invariati» e «verde con loader rigenerati» sono in
 * `cutover_evidence`: appartengono alla validazione al cutover (P3), non alla
 * chiusura della fase ombra, e non bloccano `complete`.
 *
 * `complete` attesta il criterio di uscita della fase ombra e **non autorizza**
 * il cutover: quello resta ai criteri di fase 3 di `SNAPSHOTS.md §9` e
 * all'autorizzazione di Matteo. `platform-prototype#4` resta aperta fino al
 * cutover effettivo.
 */
/** Sorgente di una sospensione: causa + classe di oggetto per gli esterni, la fonte altrimenti. */
export function suspensionKey(run) {
  return run.technical === OUTCOMES.EXTERNAL ? `esterno:${run.cause}:${run.object_class}` : `fonte:${run.source}`;
}

export function series(records, { target = 1, windowDays = 10 } = {}) {
  const errors = [];
  const ids = new Set();
  let previous = -Infinity;
  for (const [i, run] of (Array.isArray(records) ? records : []).entries()) {
    for (const field of REQUIRED) if (!(field in (run ?? {}))) errors.push(`record ${i + 1}: manca ${field}`);
    if (run?.id !== undefined) {
      if (!Number.isSafeInteger(run.id) || run.id <= 0) errors.push(`record ${i + 1}: run_id non valido ${JSON.stringify(run.id)}`);
      else if (ids.has(run.id)) errors.push(`record ${i + 1}: run_id duplicato ${run.id}`);
      ids.add(run.id);
    }
    if (run && "data_changed" in run && typeof run.data_changed !== "boolean") {
      errors.push(`record ${i + 1}: data_changed deve essere booleano`);
    }
    if (run && "regenerated" in run && !(Number.isSafeInteger(run.regenerated) && run.regenerated >= 0)) {
      errors.push(`record ${i + 1}: regenerated deve essere un intero non negativo`);
    }
    if (SUSPENSIONS.has(run?.technical) && run && (typeof run.cause !== "string" || typeof run.source !== "string")) {
      errors.push(`record ${i + 1}: causa e sorgente della sospensione devono essere testi`);
    }
    const at = time(run?.date);
    if (Number.isNaN(at)) errors.push(`record ${i + 1}: data illeggibile`);
    else if (at <= previous) errors.push(`record ${i + 1}: ordine non cronologico`);
    else previous = at;
    if (run?.technical !== undefined && !TECHNICAL.has(run.technical)) errors.push(`record ${i + 1}: esito tecnico sconosciuto ${run.technical}`);
    if (run?.p5 !== undefined && !P5.has(run.p5)) errors.push(`record ${i + 1}: esito P5 sconosciuto ${run.p5}`);
    if (SUSPENSIONS.has(run?.technical) && !(run.cause && run.source)) errors.push(`record ${i + 1}: sospensione senza causa o sorgente`);
    if (run?.technical === OUTCOMES.EXTERNAL && !(typeof run.object_class === "string" && run.object_class.trim())) {
      errors.push(`record ${i + 1}: INCONCLUSIVO esterno senza classe di oggetto (object_class)`);
    } else if (run && "object_class" in run && run.object_class !== undefined && !OBJECT_CLASSES.includes(run.object_class)) {
      errors.push(`record ${i + 1}: classe di oggetto fuori vocabolario ${JSON.stringify(run.object_class)} (ammesse: ${OBJECT_CLASSES.join(", ")})`);
    }
    if (SUSPENSIONS.has(run?.technical) && typeof run.cause === "string" && run.cause) {
      const allowed = run.technical === OUTCOMES.EXTERNAL ? EXTERNAL_CAUSES : SOURCE_CAUSES;
      if (!allowed.includes(run.cause)) {
        errors.push(`record ${i + 1}: causa fuori vocabolario ${JSON.stringify(run.cause)} (ammesse: ${allowed.join(", ")})`);
      }
    }
  }
  if (!Array.isArray(records) || !records.length) errors.push("registro vuoto");
  if (errors.length) {
    return { valid: false, errors, complete: false, label: "registro non valido", green: 0, suspended: 0, pending: 0 };
  }

  let green = [];
  let suspensions = [];
  let pending = [];
  let lastSuspension = null;
  let stopped = false;
  const events = [];
  for (const run of records) {
    const reset = run.technical === OUTCOMES.FAIL || run.technical === OUTCOMES.INTERNAL
      || run.p5 === "oltre-soglia" || run.p5 === "oltre-tetto";
    if (reset) {
      events.push(`${run.id}: azzera`);
      green = [];
      suspensions = [];
      pending = [];
      lastSuspension = null;
      stopped = false;
      continue;
    }
    if (SUSPENSIONS.has(run.technical)) {
      const key = suspensionKey(run);
      suspensions.push({ id: run.id, cause: run.cause, source: run.source, key });
      if (lastSuspension && lastSuspension.key === key) stopped = true;
      lastSuspension = { key };
      events.push(`${run.id}: sospesa (${run.cause}, ${run.source}${run.object_class ? `, ${run.object_class}` : ""})`);
      continue;
    }
    lastSuspension = null;
    if (run.p5 === "verde") {
      green.push(run);
      events.push(`${run.id}: verde`);
    } else {
      pending.push(run.id);
      events.push(`${run.id}: pendente`);
    }
  }
  const byCause = {};
  for (const s of suspensions) {
    byCause[s.cause] ??= {};
    byCause[s.cause][s.source] = (byCause[s.cause][s.source] ?? 0) + 1;
  }
  const first = green[0] ? time(green[0].date) : null;
  const last = green.at(-1) ? time(green.at(-1).date) : null;
  // Con target = 1 la finestra non è vincolante: il criterio è un ciclo chiuso.
  const withinWindow = target <= 1 || first === null || (last - first) / 864e5 <= windowDays - 1;
  // Evidenze della validazione al cutover (P3, una volta): non fanno parte del
  // criterio di chiusura della fase ombra (decisione 14/12/2026).
  const cutoverEvidence = {
    data_unchanged: green.some((run) => run.data_changed === false),
    regenerated: green.some((run) => Number(run.regenerated) > 0),
  };
  const complete = green.length >= target && !pending.length && withinWindow && !stopped;
  return {
    valid: true, errors: [], green: green.length, suspended: suspensions.length, pending: pending.length,
    suspensions_by_cause: byCause, stopped, withinWindow, cutover_evidence: cutoverEvidence, complete,
    label: `${green.length} verdi, ${suspensions.length} sospese, ${pending.length} pendenti`,
    events,
  };
}

// ── Uscite ──────────────────────────────────────────────────────────────────

export function summaryMarkdown(report) {
  const lines = [
    "### Equivalenza in ombra (P3)",
    "",
    `- Esito: **${report.outcome}**`,
  ];
  if (report.pages !== undefined) lines.push(`- Pagine confrontate: ${report.pages}`);
  for (const [level, state] of Object.entries(report.levels)) lines.push(`- Livello ${level}: ${state}`);
  if (report.registry_attribution) lines.push(`- Registry del deploy: ${report.registry_attribution.verified ? "verificato" : "NON verificato"} (${report.registry_attribution.why})`);
  if (report.classes) lines.push(`- Dati contro il deploy: D0 ${report.classes.D0}, D1 ${report.classes.D1}, D2 ${report.classes.D2}, D3 ${report.classes.D3}`);
  if (report.inputs?.accept_cache_provenance) lines.push("- Provenienza dalla cache **ammessa** (run in ombra, decisione di Gabri 7463306796)");
  if (report.loaders) {
    lines.push(`- Loader verificati (rigenerati nel deploy): ${report.loaders.verified.length}; serviti dalla cache (${OTHER_RUN}, non verificati): ${report.loaders.from_cache.length}; senza evidenza nel log: ${report.loaders.no_evidence.length}`);
  }
  for (const item of report.variations) lines.push(`- Variazione ${item.class} tra run diverse: ${item.file} — ${item.why}`);
  for (const item of report.explained) lines.push(`- D3 spiegato: ${item.file} — ${item.why}`);
  for (const item of report.cache) lines.push(`- ${item.class} servito dalla cache del deploy, ${OTHER_RUN}: ${item.file}`);
  for (const message of report.differences.slice(0, 50)) lines.push(`- ✗ ${message}`);
  if (report.differences.length > 50) lines.push(`- … altre ${report.differences.length - 50} differenze nel report`);
  return `${lines.join("\n")}\n`;
}

function main(argv) {
  const [command, ...rest] = argv;
  const flag = (name) => {
    const at = rest.indexOf(name);
    return at >= 0 ? rest[at + 1] : undefined;
  };
  if (command === "deploy-run") {
    process.stdout.write(`${JSON.stringify(deployRun(readJson(rest[0])))}\n`);
    return 0;
  }
  if (command === "artifact-state") {
    process.stdout.write(`${artifactState(readJson(rest[0]))}\n`);
    return 0;
  }
  if (command === "deploy-loaders") {
    process.stdout.write(`${JSON.stringify(deployLoaders(readFileSync(rest[0], "utf-8")))}\n`);
    return 0;
  }
  if (command === "series") {
    const result = series(readJson(rest[0]));
    console.log(result.valid ? result.label + (result.stopped ? " — serie ferma" : "") + (result.complete ? " — completa" : "")
      : `registro non valido: ${result.errors.join("; ")}`);
    return result.valid ? 0 : 1;
  }
  if (command !== "compare") {
    console.error("comandi: compare · deploy-run · artifact-state · deploy-loaders · series");
    return 2;
  }
  const optional = (name) => (flag(name) && existsSync(flag(name)) ? readJson(flag(name)) : null);
  const report = compare({
    snapshotDist: flag("--snapshot-dist") && resolve(flag("--snapshot-dist")),
    deployDist: flag("--deploy-dist") && resolve(flag("--deploy-dist")),
    index: optional("--index"),
    repo: resolve(flag("--repo") ?? "."),
    registryDeploy: optional("--registry-deploy"),
    deployStatus: flag("--deploy-status") ?? "ok",
    deployLoaders: optional("--deploy-loaders"),
    acceptCacheProvenance: rest.includes("--accept-cache-provenance"),
    mode: flag("--mode") ?? null,
  });
  if (flag("--report")) writeFileSync(flag("--report"), `${JSON.stringify(report, null, 1)}\n`, "utf-8");
  const summary = summaryMarkdown(report);
  if (flag("--summary")) writeFileSync(flag("--summary"), summary, { encoding: "utf-8", flag: "a" });
  process.stdout.write(summary);
  return report.outcome === OUTCOMES.PASS ? 0 : 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exit(main(process.argv.slice(2)));
}
