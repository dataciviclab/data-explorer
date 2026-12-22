/**
 * internal-refs.mjs — definizione unica dei riferimenti interni che non devono
 * comparire nei testi pubblici: codici di attività e decisioni, numeri di issue
 * e PR, percorsi e comandi del repository, output di sviluppo, gergo di build.
 *
 * La usano due consumatori, senza regole duplicate:
 *  - `scripts/seo-meta.mjs`: un testo con un riferimento interno non diventa
 *    una description (`internalReference`);
 *  - `scripts/check-internal-refs.mjs`: controllo automatico di sorgenti e
 *    pagine generate (`findInternalReferences`).
 *
 * `severity` vale per il controllo automatico: `error` blocca la PR se il testo
 * viene dal codice, `warning` segnala soltanto. Per le description conta
 * qualunque gruppo.
 *
 * Contenuti legittimi da non segnalare (prove in `tests/internal-refs.test.mjs`):
 * missioni PNRR (M1-M7), codici NUTS e CIG, licenze (CC-BY-SA), nomi di progetti
 * e repository, RAW/CLEAN/MART, `dataset.yml` (nome pubblico del contratto),
 * librerie come Node.js, URL.
 */

export const GROUPS = {
  activity: { label: "codice di attività o decisione", severity: "error" },
  issue: { label: "issue o PR interna", severity: "error" },
  path: { label: "percorso, file o comando", severity: "error" },
  debug: { label: "output di sviluppo", severity: "error" },
  jargon: { label: "gergo di sviluppo", severity: "warning" },
};

const URLS = /\b(?:https?:\/\/|www\.)[^\s"'<>)]+/g;
const FILE_EXT = "json|md|py|mjs|js|ts|tsx|parquet|ya?ml";

/** Regole: `whole` = il testo intero deve coincidere; `keepUrls` = si cerca anche negli URL. */
export const RULES = [
  { id: "codice-attivita", group: "activity", re: /(?<![\w-])[IUR]-\d{2}(?![\w-]|\.\d)/g },
  { id: "codice-decisione", group: "activity", re: /(?<![\w-])D-(?:\d{3}|[A-Z]{1,6}\d{0,2}(?:-[A-Z0-9]+)*)(?![\w-])/g },
  { id: "codice-follow-up", group: "activity", re: /(?<![\w-])(?:FU|DT)-[A-Z0-9]+(?:-[A-Z0-9]+)*(?![\w-])/g },
  { id: "fase-interna", group: "activity", re: /(?<![\w-])(?:G0|LIC\/R\d)(?![\w-])/g },
  { id: "issue-tra-parentesi", group: "issue", re: /\(#\d+\)/g },
  { id: "issue-repository", group: "issue", re: /(?<![\w-])[A-Z]{2,3}#\d+/g },
  { id: "issue-numero", group: "issue", re: /\b(?:issue|PR|pull request)\s+(?:n\.\s*)?#\d+/gi },
  { id: "percorso", group: "path", re: /(?<![\w./-])(?:src|docs|catalog|scripts|tests)\/[\w./[\]*-]*/g },
  { id: "file", group: "path", re: new RegExp(`(?<![\\w./-])(?!(?:dataset\\.yml|(?:node|next|vue|three|d3)\\.js)\\b)[\\w-]+(?:\\.[\\w-]+)*\\.(?:${FILE_EXT})\\b`, "gi") },
  { id: "comando", group: "path", re: /\b(?:npm run|npx|python3?|pip install)\s+[\w./:-]+/g },
  { id: "oggetto-stampato", group: "debug", re: /\bArray\(\d+\)\s*\[|\[object \w+\]/g },
  { id: "valore-vuoto", group: "debug", whole: true, re: /^(?:undefined|NaN|null)$/g },
  { id: "build", group: "jargon", re: /\bbuild-time\b|\b(?:durante il|during the|al|at) build\b/gi },
  { id: "loader", group: "jargon", re: /\bdata loaders?\b/gi },
  { id: "storage", group: "jargon", re: /\bGCS\b/g },
];

/**
 * Riferimenti interni in un testo. `groups` limita i gruppi (le guide della
 * documentazione e i blocchi di codice ammettono percorsi e gergo).
 */
export function findInternalReferences(text, { groups = Object.keys(GROUPS) } = {}) {
  const source = String(text ?? "");
  const plain = source.replace(URLS, (url) => " ".repeat(url.length));
  const out = [];
  for (const rule of RULES) {
    if (!groups.includes(rule.group)) continue;
    const subject = rule.whole ? source.trim() : plain;
    for (const m of subject.matchAll(rule.re)) {
      out.push({ rule: rule.id, group: rule.group, severity: GROUPS[rule.group].severity, match: m[0], index: m.index });
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

/** Primo riferimento interno del testo, oppure `null` (usata per le description). */
export function internalReference(text) {
  return findInternalReferences(text)[0]?.match ?? null;
}
