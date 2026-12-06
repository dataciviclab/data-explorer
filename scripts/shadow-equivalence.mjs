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
 *   3. testo renderizzato, con le sole regole puntuali R-T1/R-T2/R-T3, ognuna
 *      verificata sul valore atteso — bloccante;
 *   4. integrità: ogni file dati di A uguale (sha256) all'indice dello
 *      snapshot, o al file versionato del commit — bloccante;
 *   5. dati di A contro B: D0 identico, D1 solo ordine, D2 sola precisione
 *      numerica, D3 valori diversi; D3 ammesso solo se spiegato, forma JSON
 *      diversa = FAIL; D1/D2 segnalati come non determinismo — diagnostico.
 *
 * Esiti: PASS (livelli 1–4 verdi, nessun D3 non spiegato), FAIL,
 * INCONCLUSIVO-esterno o INCONCLUSIVO-interno (confronto non eseguibile).
 * Solo PASS conta come esecuzione tecnicamente verde.
 *
 *   node scripts/shadow-equivalence.mjs compare --snapshot-dist A --deploy-dist B
 *        --index INDEX.json --repo DIR [--registry-deploy TOPIC_INDEX.json]
 *        [--deploy-loaders STATI.json]   (stato di ogni loader nel log del deploy)
 *        [--deploy-status ok|scaduto|deploy-fallito|commit-diverso|errore-job]
 *        [--report OUT.json] [--summary OUT.md]
 *   node scripts/shadow-equivalence.mjs series REGISTRO.json
 *        conteggio della serie dell'ombra: «X verdi, N sospese, K pendenti»
 *
 * Nessuna rete: legge solo cartelle e file locali.
 */

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

export const OUTCOMES = Object.freeze({
  PASS: "PASS", FAIL: "FAIL", EXTERNAL: "INCONCLUSIVO-esterno", INTERNAL: "INCONCLUSIVO-interno",
});

/** Cause di un confronto non eseguibile: esterne (sospendono) o nostre (azzerano). */
const DEPLOY_STATUS = {
  ok: null,
  scaduto: OUTCOMES.EXTERNAL,
  "deploy-fallito": OUTCOMES.EXTERNAL,
  "guasto-github": OUTCOMES.EXTERNAL,
  "commit-diverso": OUTCOMES.INTERNAL,
  "errore-job": OUTCOMES.INTERNAL,
};

const HASHED = /\.([0-9a-f]{8})(\.[A-Za-z0-9]+)$/;
const ONLY_A = new Set(["_snapshot.json"]);
const ONLY_B = new Set(["CNAME"]);
const META_FILES = new Set(["catalog", "themes", "cards", "projects"]);
const TIME_KEYS = new Set(["generated_at", "updated_at"]);

const sha256 = (buffer) => createHash("sha256").update(buffer).digest("hex");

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
 * Normalizza le sole differenze ammesse, verificando il valore atteso:
 *  - footer di Observable Framework `<a title="…">` (eccezione di §9, come il
 *    confronto del `broken-loader`);
 *  - R-T2 (`scripts/shell.mjs:106`): blocco «Snapshot dei dati» con lo SHA
 *    installato, ammesso solo in A e solo se lo SHA è quello dello snapshot;
 *  - R-T1 (`scripts/shell.mjs:104`): «Catalogo aggiornato al AAAA-MM-GG»,
 *    con la data del catalogo dello stesso build;
 *  - R-T3 (`scripts/frames.mjs:71`): metadato «Aggiornamento» seguito dalla
 *    data del catalogo dello stesso build.
 * Una data diversa da quella attesa resta nel testo e fa fallire il confronto.
 */
export function pageText(html, { catalogDate, snapshotSha = null }) {
  let source = html.replace(/<a title="[0-9T:.-]+">[^<]*<\/a>/g, "");
  if (snapshotSha) {
    const short = snapshotSha.slice(0, 7);
    const block = new RegExp(`<br><span class="dcl-foot-snapshot">Snapshot dei dati <a [^>]*title="${snapshotSha}"[^>]*>${short}</a></span>`, "g");
    source = source.replace(block, "");
  }
  const lines = decode(stripScripts(source).replace(/<[^>]+>/g, "\n"))
    .split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
  const out = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const footer = /^Catalogo aggiornato al (\d{4}-\d{2}-\d{2}) · (.*)$/.exec(line);
    if (footer && footer[1] === catalogDate) {
      out.push(`Catalogo aggiornato al «R-T1» · ${footer[2]}`);
      continue;
    }
    if (line === "Aggiornamento" && lines[i + 1] === catalogDate) {
      out.push("Aggiornamento", "«R-T3»");
      i += 1;
      continue;
    }
    out.push(line);
  }
  return out;
}

function firstDifference(a, b) {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i += 1) if (a[i] !== b[i]) return { index: i, a: a[i] ?? "(fine)", b: b[i] ?? "(fine)" };
  return null;
}

// ── 5. Dati: classi D0–D3 ───────────────────────────────────────────────────

function canonical(value, digits = null) {
  if (Array.isArray(value)) {
    return value.map((v) => canonical(v, digits)).map((v) => [JSON.stringify(v), v]).sort((x, y) => (x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0)).map((x) => x[1]);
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

const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

/** Classe della differenza tra due file dati con lo stesso nome logico. */
export function classify(a, b) {
  if (same(a, b)) return "D0";
  if (same(canonical(a), canonical(b))) return "D1";
  if (same(canonical(a, 6), canonical(b, 6))) return "D2";
  return "D3";
}

const REF = (ref) => new RegExp(`(?<![A-Za-z0-9_-])${ref.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![A-Za-z0-9_-])`);

function flatDatasets(registry) {
  const ds = registry?.datasets ?? [];
  return Array.isArray(ds) ? ds : Object.values(ds).flat();
}

/**

 * Spiegazione di un D3. Metadati rigenerati a ogni build: ammessi se diversi
 * solo in `generated_at`/`updated_at`. File di loader, ammesso se:
 *   (a) l'ultima esecuzione (`last_run.at`) dei dataset che il loader nomina
 *       nel registry del deploy è diversa da `source_updated_at` del file
 *       nello snapshot (dati aggiornati tra i due build), oppure
 *   (b) il deploy ha servito quel loader dalla cache di Observable
 *       (`[using stale]` nel suo log): il dato viene da un'altra run, il caso
 *       che l'accordo esclude dal confronto di identità. Segnalato a parte.
 */
export function explain(name, a, b, { indexEntry, loaderText, registryDeploy, deployLoaderState = null }) {
  if (META_FILES.has(name)) {
    return same(withoutTimes(a), withoutTimes(b))
      ? { ok: true, why: "metadato rigenerato: diverso solo in generated_at/updated_at" }
      : { ok: false, why: "metadato diverso oltre generated_at/updated_at" };
  }
  if (deployLoaderState === "stale") {
    return { ok: true, cache: true, why: "il deploy ha servito il loader dalla cache: dato di un'altra run" };
  }
  if (!registryDeploy) return { ok: false, why: "registry del deploy non disponibile: D3 non spiegabile" };
  if (!loaderText) return { ok: false, why: "loader non trovato nel commit" };
  const runs = flatDatasets(registryDeploy)
    .filter((d) => [d.slug, d.url_slug].filter(Boolean).some((ref) => REF(ref).test(loaderText)))
    .map((d) => d.last_run?.at).filter(Boolean).map((t) => Date.parse(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : `${t}Z`));
  if (!runs.length) return { ok: false, why: "nessun dataset del registry nominato dal loader" };
  const deployRun = Math.max(...runs);
  const snapshotRun = indexEntry?.source_updated_at ? Date.parse(/Z|[+-]\d\d:?\d\d$/.test(indexEntry.source_updated_at) ? indexEntry.source_updated_at : `${indexEntry.source_updated_at}Z`) : NaN;
  if (Number.isNaN(snapshotRun)) return { ok: false, why: "source_updated_at assente nell'indice" };
  return deployRun !== snapshotRun
    ? { ok: true, why: `dati aggiornati tra i due build (snapshot ${new Date(snapshotRun).toISOString()}, deploy ${new Date(deployRun).toISOString()})` }
    : { ok: false, why: "stessa ultima esecuzione dei dataset letti: differenza non spiegata" };
}

// ── Confronto completo ──────────────────────────────────────────────────────

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf-8"));
}

function catalogDate(dir, inv) {
  const rel = inv.map.get("_file/data/catalog.json");
  if (!rel) return null;
  return String(readJson(join(dir, rel)).updated_at || "").slice(0, 10) || null;
}

/** Nome dell'artefatto dello snapshot per un file `_file/data/<nome>.json`. */
function indexPath(name) {
  if (name === "cards") return "cards/cards.json";
  if (name === "projects") return "projects/projects.json";
  return `data/${name}.json`;
}

export function compare({ snapshotDist, deployDist, index, repo, registryDeploy = null, deployStatus = "ok", deployLoaders = null }) {
  const report = {
    outcome: null, levels: {}, differences: [], nondeterminism: [], explained: [],
    inputs: { snapshot: index?.snapshot_id ?? null, deploy_status: deployStatus },
  };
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
  const dateA = catalogDate(snapshotDist, a);
  const dateB = catalogDate(deployDist, b);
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
    const ta = pageText(htmlA, { catalogDate: dateA, snapshotSha });
    const tb = pageText(htmlB, { catalogDate: dateB });
    const diff = firstDifference(ta, tb);
    if (diff) fail("testo", `testo: ${key}, riga ${diff.index + 1}: «${String(diff.a).slice(0, 80)}» ≠ «${String(diff.b).slice(0, 80)}»`);
  }
  report.pages = pages;

  // 4. integrità rispetto allo snapshot e ai file versionati
  report.levels.integrita = "PASS";
  const entries = new Map((index?.files ?? []).map((f) => [f.path, f]));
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

  // 5. dati contro il deploy
  report.levels.dati = "PASS";
  const classes = { D0: 0, D1: 0, D2: 0, D3: 0 };
  for (const key of dataFiles) {
    if (!b.map.has(key)) continue;
    const name = key.slice("_file/data/".length, -".json".length);
    const va = readJson(join(snapshotDist, a.map.get(key)));
    const vb = readJson(join(deployDist, b.map.get(key)));
    const kind = classify(va, vb);
    classes[kind] += 1;
    if (kind === "D0") continue;
    if (!same(shape(va), shape(vb))) {
      fail("dati", `dati: ${key}: forma JSON diversa (chiavi o tipi)`);
      continue;
    }
    if (kind === "D1" || kind === "D2") {
      report.nondeterminism.push({ file: key, class: kind });
      continue;
    }
    const loader = join(repo, "src", "data", `${name}.json.py`);
    const why = explain(name, va, vb, {
      indexEntry: entries.get(indexPath(name)),
      loaderText: existsSync(loader) ? readFileSync(loader, "utf-8") : null,
      registryDeploy,
      deployLoaderState: deployLoaders?.[name] ?? null,
    });
    if (why.ok) report.explained.push({ file: key, why: why.why, cache: Boolean(why.cache) });
    else fail("dati", `dati: ${key}: D3 non spiegato (${why.why})`);
  }
  report.classes = classes;
  report.outcome = Object.values(report.levels).every((v) => v === "PASS") ? OUTCOMES.PASS : OUTCOMES.FAIL;
  return report;
}

// ── Serie dell'ombra ────────────────────────────────────────────────────────

/**
 * Conteggio della serie (accordo P3/P5): ogni record è una run con
 * `technical` (PASS | FAIL | INCONCLUSIVO-esterno | INCONCLUSIVO-interno |
 * SOSPESA-fonte) e `p5` (verde | pendente | oltre-soglia | oltre-tetto) e `date`
 * (ISO). Regole:
 *   - FAIL, INCONCLUSIVO-interno, P5 oltre soglia o oltre tetto: azzerano;
 *   - INCONCLUSIVO-esterno e fail-closed di una fonte (SOSPESA-fonte):
 *     sospendono, non contano e non azzerano; due di fila fermano la serie;
 *   - PASS con P5 pendente: pendente, non conta finché il consuntivo non c'è;
 *   - PASS con P5 verde: verde.
 * La serie deve stare in 10 giorni di calendario dalla prima verde.
 */
export function series(records, { target = 7, windowDays = 10 } = {}) {
  let green = [];
  let suspended = 0;
  let pending = 0;
  let consecutiveSuspended = 0;
  let stopped = false;
  const events = [];
  for (const run of records) {
    const reset = run.technical === OUTCOMES.FAIL || run.technical === OUTCOMES.INTERNAL
      || run.p5 === "oltre-soglia" || run.p5 === "oltre-tetto";
    if (reset) {
      events.push(`${run.id}: azzera`);
      green = [];
      suspended = 0;
      pending = 0;
      consecutiveSuspended = 0;
      stopped = false;
      continue;
    }
    if (run.technical === OUTCOMES.EXTERNAL || run.technical === "SOSPESA-fonte") {
      suspended += 1;
      consecutiveSuspended += 1;
      if (consecutiveSuspended >= 2) stopped = true;
      events.push(`${run.id}: sospesa`);
      continue;
    }
    consecutiveSuspended = 0;
    if (run.technical === OUTCOMES.PASS && run.p5 === "verde") {
      green.push(run);
      events.push(`${run.id}: verde`);
    } else if (run.technical === OUTCOMES.PASS) {
      pending += 1;
      events.push(`${run.id}: pendente`);
    } else {
      events.push(`${run.id}: esito non riconosciuto`);
      stopped = true;
    }
  }
  const first = green[0] ? Date.parse(green[0].date) : null;
  const last = green.at(-1) ? Date.parse(green.at(-1).date) : null;
  const withinWindow = first === null || (last - first) / 864e5 <= windowDays - 1;
  return {
    green: green.length, suspended, pending, stopped, withinWindow,
    complete: green.length >= target && pending === 0 && withinWindow && !stopped,
    label: `${green.length} verdi, ${suspended} sospese, ${pending} pendenti`,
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
  if (report.classes) lines.push(`- Dati contro il deploy: D0 ${report.classes.D0}, D1 ${report.classes.D1}, D2 ${report.classes.D2}, D3 ${report.classes.D3}`);
  for (const item of report.nondeterminism) lines.push(`- Non determinismo (${item.class}): ${item.file}`);
  for (const item of report.explained) lines.push(`- D3 spiegato${item.cache ? " (cache del deploy)" : ""}: ${item.file} — ${item.why}`);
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
  if (command === "series") {
    const result = series(readJson(rest[0]));
    console.log(result.label + (result.stopped ? " — serie ferma" : "") + (result.complete ? " — completa" : ""));
    return 0;
  }
  if (command !== "compare") {
    console.error("comandi: compare … · series REGISTRO.json");
    return 2;
  }
  const registryPath = flag("--registry-deploy");
  const report = compare({
    snapshotDist: flag("--snapshot-dist") && resolve(flag("--snapshot-dist")),
    deployDist: flag("--deploy-dist") && resolve(flag("--deploy-dist")),
    index: flag("--index") && existsSync(flag("--index")) ? readJson(flag("--index")) : null,
    repo: resolve(flag("--repo") ?? "."),
    registryDeploy: registryPath && existsSync(registryPath) ? readJson(registryPath) : null,
    deployStatus: flag("--deploy-status") ?? "ok",
    deployLoaders: flag("--deploy-loaders") && existsSync(flag("--deploy-loaders")) ? readJson(flag("--deploy-loaders")) : null,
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
