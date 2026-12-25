#!/usr/bin/env node
/**
 * check-internal-refs.mjs — nessun riferimento interno nei testi pubblici.
 *
 * Regole in `scripts/lib/internal-refs.mjs`, le stesse del passo SEO. Due
 * controlli, complementari:
 *
 *   node scripts/check-internal-refs.mjs --sources
 *     testi nel codice: pagine Markdown (prosa e stringhe dei blocchi `js`),
 *     moduli e dizionari di `src/import/`, schede e progetti in `catalog/`,
 *     modello Python delle pagine progetto. Vede anche i testi che il browser
 *     inserisce dopo il caricamento. Senza build né rete: gira tra i test.
 *
 *   node scripts/check-internal-refs.mjs --site [dist/observable] [--deploy]
 *     pagine generate: testo visibile, `title`, `aria-label`,
 *     `aria-description`, `alt`, `placeholder`, `<title>`, description, Open
 *     Graph, JSON-LD; più i campi editoriali dei dati installati.
 *
 * Esito per origine del testo:
 *   - codice: errore;
 *   - dati dello snapshot: avviso tracciabile (pagina, elemento, testo, regola,
 *     snapshot), il deploy giornaliero prosegue; si corregge alla fonte;
 *   - non determinabile: errore in PR, avviso con `--deploy`.
 * Il gergo è sempre un avviso. Con `--deploy` nessun esito blocca: il codice è
 * già stato verificato nella PR e i dati non devono fermare il sito.
 *
 * Codici di uscita: 0 controllo completato senza errori; 1 completato con
 * errori; 2 **non completato** (guasto dello script, build o dati assenti).
 * Anche con `--deploy` un guasto esce con 2: nel deploy il passo non ferma la
 * pubblicazione, ma quello successivo lo segnala come controllo non eseguito.
 *
 * Eccezioni: `EXCEPTIONS`, puntuali (dove, testo esatto, regola, motivo), mai
 * valide per tutto il sito; un'eccezione non più usata è un errore.
 * Limite: un testo composto nel browser unendo più parti può sfuggire.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse as parseJs } from "acorn";
import { parse as parseHtml } from "parse5";

import { GROUPS, findInternalReferences } from "./lib/internal-refs.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ALL = Object.keys(GROUPS);
/** Nelle guide e nei blocchi di codice percorsi, comandi e termini tecnici sono il contenuto. */
const TECHNICAL_CONTEXT = ALL.filter((g) => g !== "path" && g !== "jargon");
const DOCUMENTATION = /^\/(?:metodo\/documentazione|en\/methodology\/documentation)(?:\/|$)/;

/**
 * Eccezioni puntuali: `{ scope: "sources" | "site", where, text, rule, reason }`.
 * `where` = file del repository o percorso della pagina; `text` = testo trovato.
 */
export const EXCEPTIONS = [];

const posixPath = (p) => p.split(sep).join("/");
const squash = (s) => String(s).replace(/\s+/g, " ").trim();
const excerpt = (text, index = 0, size = 160) => {
  const start = Math.max(0, index - 60);
  return squash(text.slice(start, start + size));
};

/** Stesse estensioni dei lettori Python (`card_files`, `_projects.py`). */
const isYaml = (name) => /\.ya?ml$/i.test(name);

function walk(dir, keep, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith(".") || e.name === "node_modules") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p, keep, out);
    else if (keep(e.name)) out.push(p);
  }
  return out;
}

// ── Testi nel codice ────────────────────────────────────────────────────────

/** Senza commenti HTML e senza righe di commento del codice contenuto nei template. */
const stripComments = (s) => s.replace(/<!--[\s\S]*?(?:-->|$)/g, " ").replace(/^\s*\/\/.*$/gm, " ");
/** Chiamate i cui argomenti non sono testo mostrato. */
const SILENT_CALLS = new Set(["FileAttachment", "Error", "RegExp", "URL", "require"]);

/**
 * Stringhe e parti di template di un modulo JavaScript, senza import, export
 * da file, messaggi di errore, `FileAttachment` e chiavi `*Comment` (commenti
 * HTML). `null` se il codice non si legge.
 */
export function codeStrings(code) {
  let ast;
  try {
    ast = parseJs(code, { ecmaVersion: "latest", sourceType: "module", allowAwaitOutsideFunction: true, allowReturnOutsideFunction: true, locations: true });
  } catch {
    return null;
  }
  const out = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }
    if (typeof node.type !== "string") return;
    if (node.type === "ImportDeclaration" || node.type === "ImportExpression") return;
    if (/^Export(?:Named|All)Declaration$/.test(node.type) && node.source) return;
    if ((node.type === "CallExpression" || node.type === "NewExpression") && SILENT_CALLS.has(node.callee?.name)) return;
    if (node.type === "Property" && /Comment$/.test(node.key?.name ?? node.key?.value ?? "")) return;
    if (node.type === "Literal" && typeof node.value === "string") out.push({ text: node.value, line: node.loc.start.line });
    if (node.type === "TemplateElement") out.push({ text: node.value.cooked ?? node.value.raw, line: node.loc.start.line });
    for (const [key, value] of Object.entries(node)) if (key !== "loc") visit(value);
  };
  visit(ast);
  return out;
}

/** Prosa e blocchi `js` di una pagina Markdown, con il numero di riga. */
export function markdownParts(md) {
  const prose = [];
  const blocks = [];
  let fence = null;
  // Commenti HTML e commenti YAML del front matter: non pubblicati. Le righe restano al loro posto.
  const head = md.match(/^---\r?\n[\s\S]*?\r?\n---/)?.[0].length ?? 0;
  const source = md.slice(0, head).replace(/^#.*$/gm, "") + md.slice(head);
  const clean = source.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
  clean.split(/\r?\n/).forEach((raw, i) => {
    const m = raw.match(/^\s*(`{3,}|~{3,})\s*(\w*)/);
    if (fence) {
      if (m && m[1][0] === fence.mark && !m[2]) {
        if (fence.lang === "js") blocks.push({ code: fence.lines.join("\n"), line: fence.line });
        fence = null;
      } else fence.lines.push(raw);
    } else if (m) fence = { mark: m[1][0], lang: m[2], lines: [], line: i + 2 };
    else prose.push({ text: raw, line: i + 1 });
  });
  return { prose, blocks };
}

/** Prosa di una riga: senza codice, espressioni `${…}`, attributi non visibili e destinazioni dei link. */
function visibleProse(line) {
  return line
    .replace(/`[^`]*`/g, " ")
    .replace(/<(code|pre)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/\]\([^)]*\)/g, "] ")
    .replace(/\s(?!title=|aria-label=|aria-description=|alt=|placeholder=|content=)[\w:-]+=(?:"[^"]*"|'[^']*')/g, " ");
}

/** Campi dei YAML editoriali che non sono testo mostrato. */
const YAML_TECHNICAL = /^\s*(?:-\s*)?(?:mart|slug|type|url|site|source_url|successor|x|y|value|format|filter|column|measure|dimension|id)\s*:/;

/** Violazioni nei testi del codice. */
export function checkSources(root = ROOT) {
  const findings = [];
  const add = (file, line, text, groups) => {
    for (const f of findInternalReferences(text, { groups })) {
      findings.push({ scope: "sources", origin: "codice", where: file, line, element: "testo", ...f, text: excerpt(text, f.index) });
    }
  };
  const read = (p) => readFileSync(p, "utf-8");
  const rel = (p) => posixPath(relative(root, p));
  const strings = (file, code, offset, groups) => {
    const list = codeStrings(code);
    if (!list) return false;
    for (const s of list) add(file, s.line + offset, stripComments(s.text), groups);
    return true;
  };

  const generated = (text) => text.includes("<!-- generated by scripts/build_projects.py");
  for (const p of walk(join(root, "src"), (n) => n.endsWith(".md"))) {
    const file = rel(p);
    const md = read(p);
    if (generated(md)) continue; // pagine progetto: output del job dati, viste da --site
    const technical = DOCUMENTATION.test(`/${file.replace(/^src\//, "").replace(/\.md$/, "")}`);
    const { prose, blocks } = markdownParts(md);
    for (const { text, line } of prose) {
      add(file, line, visibleProse(text), technical ? TECHNICAL_CONTEXT : ALL);
      for (const [span] of text.matchAll(/`[^`]*`/g)) add(file, line, span, TECHNICAL_CONTEXT);
    }
    // I blocchi con sintassi propria di Observable non sempre si leggono: il testo resta coperto dalle regole sulle righe.
    for (const b of blocks) if (!strings(file, b.code, b.line - 1, ALL)) add(file, b.line, b.code.replace(/\/\/.*$/gm, " "), ["activity", "issue"]);
  }
  for (const p of walk(join(root, "src/import"), (n) => n.endsWith(".js"))) {
    const file = rel(p);
    if (file.startsWith("src/import/assistant/")) continue; // anteprima non pubblicata
    // I template di pagina contengono codice (import, FileAttachment): i loro
    // percorsi si verificano sulle pagine generate e sui dizionari `TEXT`.
    const groups = file.startsWith("src/import/pages/") ? ALL.filter((g) => g !== "path") : ALL;
    if (!strings(file, read(p), 0, groups)) throw new Error(`${file}: codice non leggibile`);
  }
  for (const p of [...walk(join(root, "catalog/cards"), isYaml), ...walk(join(root, "catalog/projects"), isYaml)]) {
    read(p).split(/\r?\n/).forEach((raw, i) => {
      const text = raw.replace(/(^|\s)#(?!\d).*$/, "$1");
      if (!YAML_TECHNICAL.test(text)) add(rel(p), i + 1, text, ALL);
    });
  }
  const generator = join(root, "src/data/_projects.py");
  if (existsSync(generator)) {
    read(generator).split(/\r?\n/).forEach((raw, i) => {
      if (/<\/\w+>/.test(raw) && !/^\s*#/.test(raw)) add("src/data/_projects.py", i + 1, visibleProse(raw), ALL);
    });
  }
  return findings;
}

/** Dizionari `TEXT` dei template di pagina: qui valgono anche percorsi e comandi. */
export function checkDictionary(file, dictionary, { technical = false } = {}) {
  const findings = [];
  const visit = (value, key) => {
    if (/Comment$/.test(key)) return;
    if (typeof value === "function") visit(safeCall(value), key);
    else if (Array.isArray(value)) value.forEach((v, i) => visit(v, `${key}[${i}]`));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) visit(v, `${key}.${k}`);
    else if (typeof value === "string") {
      const text = value.replace(/`[^`]*`|<(code|pre)\b[\s\S]*?<\/\1>/g, " ");
      for (const f of findInternalReferences(text, { groups: technical ? TECHNICAL_CONTEXT : ALL })) {
        findings.push({ scope: "sources", origin: "codice", where: file, line: null, element: key, ...f, text: excerpt(text, f.index) });
      }
    }
  };
  visit(dictionary, "TEXT");
  return findings;
}
const PROBE = new Proxy(() => "1", { get: (_, k) => (k === Symbol.toPrimitive ? () => "1" : "1") });
function safeCall(fn) {
  try {
    return fn(PROBE, "1", "1");
  } catch {
    return "";
  }
}

// ── Pagine generate ─────────────────────────────────────────────────────────

const ATTRS = new Set(["title", "aria-label", "aria-description", "alt", "placeholder"]);
const HIDDEN = new Set(["script", "style", "template", "noscript"]);

/** Testi pubblici di una pagina: `{ element, text, code }`. */
export function pageTexts(html) {
  const out = [];
  const visit = (node, code) => {
    if (node.nodeName === "#text") {
      if (node.value.trim()) out.push({ element: "testo", text: squash(node.value), code });
      return;
    }
    const tag = node.tagName;
    const attrs = Object.fromEntries((node.attrs || []).map((a) => [a.name, a.value]));
    for (const [name, value] of Object.entries(attrs)) if (ATTRS.has(name) && value.trim()) out.push({ element: name, text: squash(value), code: false });
    if (tag === "meta") {
      const name = attrs.name || attrs.property || "";
      if (name === "description" || /^(?:og|twitter):/.test(name)) out.push({ element: name, text: squash(attrs.content || ""), code: false });
      return;
    }
    if (tag === "script") {
      if (attrs.type === "application/ld+json") {
        const values = (v) => (typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(values) : []);
        for (const text of values(JSON.parse(node.childNodes[0]?.value || "null"))) out.push({ element: "JSON-LD", text: squash(text), code: false });
      }
      return;
    }
    if (HIDDEN.has(tag)) return;
    for (const c of node.childNodes || []) visit(c, code || tag === "code" || tag === "pre");
  };
  visit(parseHtml(html), false);
  return out;
}

const routeOf = (rel) => {
  const p = `/${rel.replace(/\.html$/, "")}`;
  return p.endsWith("/index") ? p.slice(0, -"index".length) : p;
};

/** Campi editoriali dei dati installati, quelli che le pagine mostrano nel browser. */
const EDITORIAL = /^(?:name|title|description|intro|hook|note|notes|label|sub|source|license|warnings|\w+_label|theme_name)(?:_en)?$/;
export function editorialFields(doc) {
  const out = [];
  const visit = (value, field, path) => {
    if (typeof value === "string") {
      if (EDITORIAL.test(field)) out.push({ field: path, text: squash(value) });
    } else if (Array.isArray(value)) value.forEach((v, i) => visit(v, field, `${path}[${v?.slug ?? i}]`));
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) if (k !== "data") visit(v, k, path ? `${path}.${k}` : k);
  };
  visit(doc, "", "");
  return out;
}
const EDITORIAL_FILES = ["catalog.json", "cards.json", "themes.json", "projects.json"];

/** Stessa forma per HTML, JSON e Markdown: serve solo a cercare un testo in un file. */
const normalize = (s) => squash(String(s)
  .replace(/\\"/g, '"').replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"));

/**
 * Origine di un testo trovato in una pagina. Una pagina che è essa stessa un
 * artefatto dello snapshot (progetti italiani) decide da sé; altrimenti si cerca
 * il testo nel codice e nei dati: se è in entrambi vale come codice.
 */
export function originFinder(root = ROOT) {
  const dataDirs = [join(root, "src/data"), join(root, "src/.observablehq/cache/data")];
  const data = dataDirs.flatMap((d) => EDITORIAL_FILES.map((f) => join(d, f))).filter(existsSync).map((p) => normalize(readFileSync(p, "utf-8"))).join("\n");
  const isGenerated = (text) => text.includes("<!-- generated by scripts/build_projects.py");
  const code = [
    ...walk(join(root, "src"), (n) => /\.(?:md|js|py)$/.test(n)),
    ...walk(join(root, "scripts"), (n) => /^(?:shell|frames|build_docs|seo|seo-meta)\.mjs$/.test(n)),
    ...walk(join(root, "catalog"), (n) => isYaml(n) || n.endsWith(".md")),
    join(root, "catalog/themes.json"),
  ].filter(existsSync).map((p) => readFileSync(p, "utf-8")).filter((s) => !isGenerated(s)).map(normalize).join("\n");
  return ({ rel, text }) => {
    const source = join(root, "src", rel.replace(/\.html$/, ".md"));
    if (existsSync(source)) {
      const md = readFileSync(source, "utf-8");
      if (isGenerated(md) && normalize(md).includes(normalize(text))) return "dati";
    }
    const needle = normalize(text);
    if (code.includes(needle)) return "codice";
    if (data.includes(needle)) return "dati";
    return "non determinabile";
  };
}

/** Riferimenti interni nelle pagine generate e nei campi editoriali dei dati. */
export function checkSite(dist, { root = ROOT, originOf = originFinder(root) } = {}) {
  const findings = [];
  const pages = walk(dist, (n) => n.endsWith(".html"));
  if (!pages.length) throw new Error(`nessuna pagina in ${dist}: eseguire prima il build`);
  const cache = new Map();
  const origin = (rel, text) => {
    const key = `${rel.startsWith("progetti/") ? rel : ""}\0${text}`;
    if (!cache.has(key)) cache.set(key, originOf({ rel, text }));
    return cache.get(key);
  };
  for (const p of pages) {
    const rel = posixPath(relative(dist, p));
    const path = routeOf(rel);
    for (const { element, text, code } of pageTexts(readFileSync(p, "utf-8"))) {
      const groups = code || DOCUMENTATION.test(path) ? TECHNICAL_CONTEXT : ALL;
      for (const f of findInternalReferences(text, { groups })) {
        findings.push({ scope: "site", where: path, element, ...f, text: excerpt(text, f.index), origin: origin(rel, text) });
      }
    }
  }
  for (const name of EDITORIAL_FILES) {
    const file = [join(root, "src/data", name), join(root, "src/.observablehq/cache/data", name)].find(existsSync);
    // Un file assente renderebbe verde un controllo parziale.
    if (!file) throw new Error(`${name} assente: testi dei dati non verificabili`);
    for (const { field, text } of editorialFields(JSON.parse(readFileSync(file, "utf-8")))) {
      for (const f of findInternalReferences(text)) {
        findings.push({ scope: "site", where: name, element: field, ...f, text: excerpt(text, f.index), origin: "dati" });
      }
    }
  }
  return { findings, pages: pages.length };
}

// ── Esito ───────────────────────────────────────────────────────────────────

/** Livello di ogni segnalazione ed eccezioni non usate. */
export function evaluate(findings, { scope, deploy = false, exceptions = EXCEPTIONS } = {}) {
  const used = new Set();
  const errors = [];
  const warnings = [];
  for (const f of findings) {
    const ex = exceptions.find((e) => e.scope === scope && e.where === f.where && e.rule === f.rule && e.text === f.match);
    if (ex) {
      used.add(ex);
      continue;
    }
    const warn = deploy || f.severity === "warning" || f.origin === "dati";
    (warn ? warnings : errors).push(f);
  }
  for (const e of exceptions) {
    if (!["sources", "site"].includes(e.scope) || !e.where || !e.text || !e.rule || !String(e.reason || "").trim()) {
      errors.push({ scope, where: "EXCEPTIONS", element: "eccezione", rule: "eccezione-incompleta", match: String(e.text ?? ""), text: JSON.stringify(e), origin: "codice" });
    } else if (e.scope === scope && !used.has(e)) {
      (deploy ? warnings : errors).push({ scope, where: e.where, element: "eccezione", rule: "eccezione-non-usata", match: e.text, text: e.reason, origin: "codice" });
    }
  }
  return { errors, warnings };
}

/** Una riga per testo e regola, con l'elenco delle pagine: lo stesso testo può stare su molte pagine. */
export function groupFindings(list) {
  const groups = new Map();
  for (const f of list) {
    const key = [f.origin, f.rule, f.match, f.element.replace(/^.*\./, ""), f.text].join("\0");
    if (!groups.has(key)) groups.set(key, { ...f, where: [] });
    const g = groups.get(key);
    const at = f.line ? `${f.where}:${f.line}` : f.where;
    if (!g.where.includes(at)) g.where.push(at);
  }
  return [...groups.values()];
}

const row = (g) => `[${g.origin}] ${g.rule} «${g.match}» in ${g.element}: ${g.text} (${g.where.length > 3 ? `${g.where.length} pagine, es. ${g.where.slice(0, 2).join(", ")}` : g.where.join(", ")})`;

const annotate = (level, text) => (process.env.GITHUB_ACTIONS ? `::${level}::${text}` : `${level === "error" ? "✗" : "!"} ${text}`);
const stepSummary = (text) => {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\n### Riferimenti interni\n\n${text}\n`);
};

function options(argv, root) {
  const siteAt = argv.indexOf("--site");
  const arg = argv[siteAt + 1];
  const dist = resolve(root, arg && !arg.startsWith("--") ? arg : "dist/observable");
  // Il rapporto sta accanto al sito, mai dentro: `dist/seo/`, come l'inventario SEO.
  return { deploy: argv.includes("--deploy"), scope: siteAt >= 0 ? "site" : "sources", dist, reportFile: join(dirname(dist), "seo/internal-refs.json") };
}
function writeReport(file, report) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(report, null, 1)}\n`, "utf-8");
}

async function execute({ deploy, scope, dist, reportFile }, root) {
  let findings;
  let pages = null;
  let snapshot = null;
  if (scope === "site") {
    ({ findings, pages } = checkSite(dist, { root }));
    const installed = join(root, ".snapshot/installed.json");
    if (existsSync(installed)) snapshot = JSON.parse(readFileSync(installed, "utf-8")).sha ?? null;
  } else {
    findings = [...checkSources(root), ...(await checkPageDictionaries(root))];
  }
  const { errors, warnings } = evaluate(findings, { scope, deploy });
  const report = { completed: true, scope, deploy, snapshot, pages, errors: groupFindings(errors), warnings: groupFindings(warnings) };
  for (const g of report.warnings) console.warn(annotate("warning", row(g)));
  for (const g of report.errors) console.error(annotate("error", row(g)));
  const summary = `riferimenti interni (${scope === "site" ? `${pages} pagine` : "sorgenti"}${snapshot ? `, snapshot ${snapshot.slice(0, 7)}` : ""}): ${report.errors.length} errori, ${report.warnings.length} avvisi`;
  if (scope === "site") {
    writeReport(reportFile, report);
    stepSummary(`${summary}\n${[...report.errors, ...report.warnings].slice(0, 30).map((g) => `- ${row(g)}`).join("\n")}`);
  }
  console.log(summary);
  return errors.length ? 1 : 0;
}

/** Esegue il controllo e ne restituisce il codice di uscita (0, 1 o 2: vedi in testa). */
export async function run(argv, { root = ROOT } = {}) {
  const opts = options(argv, root);
  try {
    return await execute(opts, root);
  } catch (error) {
    // Un guasto non è un controllo superato: messaggio, riepilogo e rapporto lo dicono.
    const message = `controllo dei riferimenti interni NON COMPLETATO: ${squash(error.message)}`;
    console.error(annotate("error", message));
    if (opts.scope === "site") {
      writeReport(opts.reportFile, { completed: false, scope: opts.scope, deploy: opts.deploy, error: squash(error.message) });
      stepSummary(message);
    }
    return 2;
  }
}

/** Dizionari dei template di pagina (percorsi e comandi compresi). */
export async function checkPageDictionaries(root = ROOT) {
  const findings = [];
  for (const p of walk(join(root, "src/import/pages"), (n) => n.endsWith(".js"))) {
    const mod = await import(pathToFileURL(p).href);
    const file = posixPath(relative(root, p));
    // Documentazione: percorsi e comandi sono il contenuto. Scheda: `TEXT`
    // contiene anche codice della pagina (import), coperto dal sito generato.
    const technical = /\/(?:documentation|data-card)\.js$/.test(file);
    if (mod.TEXT) findings.push(...checkDictionary(file, mod.TEXT, { technical }));
  }
  return findings;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await run(process.argv.slice(2));
}
