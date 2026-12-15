/**
 * i18n-neutral.mjs — allowlist `NEUTRAL` dei test di parità IT/EN (U-05).
 *
 * I test di parità confrontano i segmenti di testo visibili della pagina
 * italiana e di quella inglese: un segmento uguale nelle due lingue è un testo
 * non tradotto, salvo che stia qui. Regola concordata nella review di
 * data-explorer#362 (follow-up del lotto 3): l'allowlist contiene **solo** nomi
 * propri, identificatori e termini tecnici condivisi dalle due lingue, più la
 * punteggiatura e i numeri che restano segmenti a sé. **Mai prosa**: una frase
 * uguale nelle due lingue è un errore di traduzione, non un'eccezione.
 *
 * Il test `tests/i18n-neutral.test.mjs` verifica la regola (lunghezza massima,
 * nessuna parola italiana di uso comune). Aggiungere una voce qui richiede che
 * rientri in una delle categorie sotto.
 */

/** Punteggiatura, simboli e numeri che il confronto isola come segmenti. */
export const PUNCTUATION = ["→", "·", ")", ".", ";", ",", "(", ":", "01", "02", "03", "04"];

/** Nomi propri di servizi, prodotti e fasi del Lab. */
export const PROPER_NAMES = ["GitHub Discussions", "Discord", "LinkedIn", "Data Explorer", "Radar", "Scouting"];

/** Termini di GitHub e ruoli della community, uguali nelle due lingue. */
export const GITHUB_TERMS = [
  "Discussion", "Issue", "Pull Request", "Maintainer", "Core contributor", "Contributor", "Reviewer", "Discussion → issue → PR",
];

/** Identificatori: etichette, stati, slug, percorsi, file, riferimenti di attività. */
export const IDENTIFIERS = [
  "good first issue", "core-team", "community", "social", "governance",
  "intake", "incubating", "ready-for-promotion", "promoted", "support dataset",
  "progetto-pilota", "rifiuti-urbani", "dataciviclab/dataciviclab · chi-siamo",
  "I-16 (#6)",
];

/** Termini tecnici e percorsi del sito. */
export const TECHNICAL = [
  "RAW → CLEAN → MART", "dataset.yml", "sql/clean.sql", "sql/mart.sql", "source-observatory / source-check",
  "src/data/projects.json", "· catalog.json, projects.json",
  "Observable Framework · /dataset/&lt;slug&gt; · /schede/&lt;slug&gt;",
];

/** Tutte le voci ammesse, con la loro categoria (per il test della regola). */
export const NEUTRAL_ENTRIES = [
  ...PUNCTUATION.map((v) => [v, "punteggiatura"]),
  ...PROPER_NAMES.map((v) => [v, "nome proprio"]),
  ...GITHUB_TERMS.map((v) => [v, "termine GitHub"]),
  ...IDENTIFIERS.map((v) => [v, "identificatore"]),
  ...TECHNICAL.map((v) => [v, "termine tecnico"]),
];

const pick = (values) => new Set(values);

/** Homepage (lotto 1): stessi valori ammessi dal 10/12. */
export const NEUTRAL_HOME = pick([
  ")", "01", "02", "03", "04", "·", "Scouting", "core-team", "good first issue", "I-16 (#6)", "Discussion → issue → PR",
  "· catalog.json, projects.json", "Observable Framework · /dataset/&lt;slug&gt; · /schede/&lt;slug&gt;",
]);

/** Pagine istituzionali (lotto 2): stessi valori ammessi dal 10/12. */
export const NEUTRAL_INSTITUTIONAL = pick([
  "→", "·", ")", ".", ";", ",", "(", "01", "02", "03", "04", ":",
  "GitHub Discussions", "Discord", "LinkedIn", "Discussion", "Issue", "Pull Request", "Maintainer", "Core contributor", "Contributor", "Reviewer",
  "good first issue", "core-team", "community", "social", "governance", "Scouting",
  "intake", "incubating", "ready-for-promotion", "promoted", "support dataset",
  "RAW → CLEAN → MART", "dataset.yml", "sql/clean.sql", "sql/mart.sql", "source-observatory / source-check", "Data Explorer",
  "Radar", "dataciviclab/dataciviclab · chi-siamo", "progetto-pilota", "rifiuti-urbani", "Observable Framework · /dataset/&lt;slug&gt; · /schede/&lt;slug&gt;", "src/data/projects.json",
]);
