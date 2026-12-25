/**
 * Controllo automatico sui riferimenti interni (scripts/check-internal-refs.mjs)
 * e regole condivise con il passo SEO (scripts/lib/internal-refs.mjs).
 * Offline: i sorgenti si leggono dal checkout, le pagine sono di prova.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

import {
  EXCEPTIONS, checkDictionary, checkPageDictionaries, checkSite, checkSources, codeStrings, editorialFields, evaluate, groupFindings, markdownParts, originFinder, pageTexts, run,
} from "../scripts/check-internal-refs.mjs";
import { GROUPS, RULES, findInternalReferences, internalReference } from "../scripts/lib/internal-refs.mjs";
import { internalReference as seoReference } from "../scripts/seo-meta.mjs";

const rules = (text, options) => findInternalReferences(text, options).map((f) => f.rule);

describe("regole condivise", () => {
  it("una sola definizione per SEO e controllo automatico", () => {
    assert.equal(seoReference, internalReference);
  });

  const POSITIVE = {
    "codice-attivita": ["arrivano con I-12", "indice unico (U-07)", "regola R-06"],
    "codice-decisione": ["decisione D-G", "D-FED-01", "D-U06-12", "D-065", "D-STATO-01"],
    "codice-follow-up": ["FU-RIF-CHECK", "DT-U03-01"],
    "fase-interna": ["dopo il G0", "LIC/R8"],
    "issue-tra-parentesi": ["Lab Ops (#19)"],
    "issue-repository": ["vedi PP#24", "DE#398", "ACB#115"],
    "issue-numero": ["(issue #25)", "PR #12", "issue n. #3"],
    percorso: ["src/data/projects.json", "docs/dataset-card.md", "catalog/cards"],
    file: ["catalog.json", "irpef-capoluoghi.json.py", "strings.js"],
    comando: ["esegui npm run cards", "python3 scripts/build_cards.py"],
    "oggetto-stampato": ["Array(50) [Object, Object, …]", "[object Object]"],
    "valore-vuoto": ["undefined", " NaN "],
    build: ["calcolato a build-time", "KPI al build", "query durante il build"],
    loader: ["non è disponibile nel data loader", "no data loaders"],
    storage: ["query a GCS"],
  };
  it("un caso positivo per ogni regola", () => {
    assert.deepEqual(Object.keys(POSITIVE).sort(), RULES.map((r) => r.id).sort());
    for (const [rule, texts] of Object.entries(POSITIVE)) for (const t of texts) assert.ok(rules(t).includes(rule), `${rule}: ${t}`);
  });

  it("contenuti legittimi: nessuna segnalazione", () => {
    for (const t of [
      "Missioni M1, M2 e M7 del PNRR", "M1-M7", "NUTS3 ITC11, regione ITI4", "CIG Z1A2B3C4D5", "COVID-19 e sanità", "vertice G7 e G20",
      "CC-BY-SA 4.0", "© European Union, 1995–2026, source: Eurostat (Decisione 2011/833/UE)", "PM10 e PM2.5", "R-134a", "CO2 equivalente", "modello F24",
      "RAW → CLEAN → MART", "contratto dataset.yml", "sql/clean.sql e sql/mart.sql", "source-observatory", "dataset-incubator", "Node.js e D3.js",
      "Snapshot dei dati 6a3e058", "#appalti #anac", "Discussion → issue → PR", "good first issue", "scheda n. 12", "importo_lotto", "mart_annuale",
      "https://github.com/dataciviclab/data-explorer/blob/main/cross-views/defs/x.sql", "Serie D-Day", "2010-2024", "Art. 5, c. 2-bis", "We build reproducible datasets",
      "Rapporto definiti/sopravvenuti", "valore non definito: undefined nel testo", "null e NaN sono valori SQL",
    ]) assert.deepEqual(findInternalReferences(t), [], t);
  });

  it("guide e blocchi di codice: percorsi e gergo ammessi, codici di attività vietati", () => {
    const groups = Object.keys(GROUPS).filter((g) => g !== "path" && g !== "jargon");
    assert.deepEqual(rules("npm run docs scrive src/data/x.json su GCS", { groups }), []);
    assert.deepEqual(rules("vedi I-19 (#18)", { groups }), ["codice-attivita", "issue-tra-parentesi"]);
  });
});

describe("testi del codice", () => {
  it("nessun riferimento interno nei sorgenti pubblicati", async () => {
    const { errors, warnings } = evaluate([...checkSources(), ...(await checkPageDictionaries())], { scope: "sources" });
    assert.deepEqual(errors.map((f) => `${f.where}:${f.line ?? f.element} ${f.rule} «${f.match}»`), []);
    // Unico termine tecnico rimasto: GCS nella descrizione del toolkit, in Documentazione.
    assert.deepEqual([...new Set(warnings.map((f) => `${f.where} ${f.match}`))], ["src/import/pages/documentation.js GCS"]);
  });

  it("stringhe del codice: legge testi e template, salta import, FileAttachment, errori e commenti", () => {
    const code = [
      'import { a } from "./src/data/x.json";', 'const f = await FileAttachment("../data/catalog.json").json();', 'throw new Error("projects.json assente");',
      "// commento I-19", 'const t = {visibile: "arriva con I-12", routesComment: "U-03"};', "display(html`<p>(#14) ${t}</p>`);",
    ].join("\n");
    assert.deepEqual(codeStrings(code).filter((s) => s.text.trim()).map((s) => [s.text, s.line]), [["arriva con I-12", 5], ["<p>(#14) ", 6], ["</p>", 6]]);
    assert.equal(codeStrings("const ="), null);
  });

  it("Markdown: prosa e blocchi js separati, commenti HTML e del front matter esclusi", () => {
    const md = ["---", "title: X", "# nota U-03", "---", "<!-- U-05 -->", "Testo", "```js", 'const a = "b";', "```", "# Titolo"].join("\n");
    const { prose, blocks } = markdownParts(md);
    assert.ok(!prose.some((p) => /U-0/.test(p.text)));
    assert.ok(prose.some((p) => p.text === "# Titolo" && p.line === 10));
    assert.deepEqual(blocks, [{ code: 'const a = "b";', line: 8 }]);
  });

  it("un riferimento reintrodotto in pagina, modulo, scheda o generatore è un errore", () => {
    const root = mkdtempSync(join(tmpdir(), "refs-"));
    const put = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s, "utf-8"); };
    try {
      put("src/dataset/x.md", "Nota (issue #25).\n\n```js\ndisplay(html`<p>vedi I-19</p>`)\n```\n");
      put("src/import/m.js", 'export const T = {a: "Fonte: src/data/catalog.json"};\n');
      put("catalog/cards/repo-a/x.yml", '# commento (issue #9)\nmart: catalog.json\nnotes:\n  - "Nessun mart (issue #25)"\n');
      put("catalog/cards/repo-a/y.yaml", 'notes:\n  - "Nota (issue #26)"\n');
      put("catalog/cards/repo-b/z.YML", 'notes:\n  - "Nota (issue #27)"\n');
      put("src/data/_projects.py", '# docs/x.md\nreturn f"""<dd class="is-mono">src/data/projects.json</dd>"""\n');
      put("src/progetti/p.md", "<!-- generated by scripts/build_projects.py — non modificare a mano -->\nsrc/data/projects.json\n");
      const { errors } = evaluate(checkSources(root), { scope: "sources" });
      assert.deepEqual(errors.map((f) => `${f.where}:${f.line} ${f.match}`).sort(), [
        "catalog/cards/repo-a/x.yml:4 issue #25", "catalog/cards/repo-a/y.yaml:2 issue #26", "catalog/cards/repo-b/z.YML:2 issue #27", "src/data/_projects.py:2 src/data/projects.json", "src/dataset/x.md:1 issue #25", "src/dataset/x.md:4 I-19", "src/import/m.js:1 src/data/catalog.json",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("dizionari: funzioni ed elenchi compresi", () => {
    const found = checkDictionary("x.js", { it: { lead: (n) => `${n.total} voci di catalog.json`, sort: [["a", "npm run x"]], xComment: "U-03" } });
    assert.deepEqual(found.map((f) => [f.element, f.match]), [["TEXT.it.lead", "catalog.json"], ["TEXT.it.sort[0][1]", "npm run x"]]);
  });
});

describe("pagine generate", () => {
  it("legge testo, attributi, metadati e JSON-LD; ignora script, stili e commenti", () => {
    const html = '<!doctype html><html><head><title>Titolo</title><meta name="description" content="D"><meta property="og:title" content="O"><style>.a{}</style><script type="application/ld+json">{"name":"J"}</script><script>var x="I-19"</script></head><body><!-- U-03 --><p title="T" aria-label="A">testo <code>src/x</code></p><img alt="L"><input placeholder="P"></body></html>';
    assert.deepEqual(pageTexts(html).map((t) => [t.element, t.text, t.code]), [
      ["testo", "Titolo", false], ["description", "D", false], ["og:title", "O", false], ["JSON-LD", "J", false], ["title", "T", false], ["aria-label", "A", false],
      ["testo", "testo", false], ["testo", "src/x", true], ["alt", "L", false], ["placeholder", "P", false],
    ]);
  });

  it("origine: codice = errore; dati dello snapshot = avviso; non determinabile = errore in PR, avviso nel deploy", () => {
    const root = mkdtempSync(join(tmpdir(), "refs-"));
    const put = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s, "utf-8"); };
    const marker = "<!-- generated by scripts/build_projects.py — non modificare a mano -->";
    try {
      put("src/esplora.md", "Arriva con I-19.");
      put("src/progetti/p.md", `${marker}\n<dd>src/data/projects.json</dd>`);
      put("scripts/seo.mjs", '"src/data/projects.json"');
      put("src/data/cards.json", JSON.stringify({ x: { notes: ["Nota (issue #25)"], blocks: [{ data: [{ label: "I-10" }] }] } }));
      for (const f of ["catalog", "themes", "projects"]) put(`src/data/${f}.json`, "{}");
      put("dist/esplora.html", "<p>Arriva con I-19.</p>");
      put("dist/progetti/p.html", "<dd>src/data/projects.json</dd>");
      put("dist/z.html", "<p>ignoto PP#1</p>");
      const { findings, pages } = checkSite(join(root, "dist"), { root, originOf: originFinder(root) });
      assert.equal(pages, 3);
      assert.deepEqual(findings.map((f) => [f.where, f.match, f.origin]), [
        ["/esplora", "I-19", "codice"], ["/progetti/p", "src/data/projects.json", "dati"], ["/z", "PP#1", "non determinabile"], ["cards.json", "issue #25", "dati"],
      ]);
      const pr = evaluate(findings, { scope: "site", exceptions: [] });
      assert.deepEqual([pr.errors.length, pr.warnings.length], [2, 2]);
      const deploy = evaluate(findings, { scope: "site", deploy: true, exceptions: [] });
      assert.deepEqual([deploy.errors.length, deploy.warnings.length], [0, 4]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("campi editoriali dei dati: solo testi mostrati, non slug né valori", () => {
    assert.deepEqual(editorialFields({ datasets: [{ slug: "a", name: "N", location: "gs://x.parquet", notes: ["n1"] }] }), [{ field: "datasets[a].name", text: "N" }, { field: "datasets[a].notes[0]", text: "n1" }]);
  });

  it("stesso testo su molte pagine: una sola voce con l'elenco delle pagine", () => {
    const f = { origin: "dati", rule: "file", match: "x.json", element: "testo", text: "x.json" };
    assert.deepEqual(groupFindings([{ ...f, where: "/a" }, { ...f, where: "/b" }]).map((g) => g.where), [["/a", "/b"]]);
  });
});

describe("esito del comando", () => {
  /** Sito minimo: `pages` = pagine generate, `files` = sorgenti e dati aggiuntivi. */
  async function outcome(argv, { pages = { "ok.html": "<p>testo pubblico</p>" }, files = {}, without = [] } = {}) {
    const root = mkdtempSync(join(tmpdir(), "refs-run-"));
    const put = (p, s) => { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), s, "utf-8"); };
    for (const f of ["catalog", "cards", "themes", "projects"]) if (!without.includes(f)) put(`src/data/${f}.json`, "{}");
    for (const [p, s] of Object.entries(files)) put(p, s);
    for (const [p, s] of Object.entries(pages)) put(`dist/observable/${p}`, s);
    const { error, warn, log } = console;
    const lines = [];
    console.error = console.warn = console.log = (l) => lines.push(l);
    const summary = process.env.GITHUB_STEP_SUMMARY;
    delete process.env.GITHUB_STEP_SUMMARY;
    try {
      const code = await run(argv, { root });
      return { code, output: lines.join("\n"), report: JSON.parse(readFileSync(join(root, "dist/seo/internal-refs.json"), "utf-8")) };
    } finally {
      Object.assign(console, { error, warn, log });
      if (summary !== undefined) process.env.GITHUB_STEP_SUMMARY = summary;
      rmSync(root, { recursive: true, force: true });
    }
  }
  const PR = ["--site", "dist/observable"];
  const DEPLOY = [...PR, "--deploy"];

  it("sito pulito: 0 in PR e nel deploy", async () => {
    for (const argv of [PR, DEPLOY]) {
      const { code, report } = await outcome(argv);
      assert.deepEqual([code, report.completed, report.errors.length, report.warnings.length], [0, true, 0, 0]);
    }
  });

  it("riferimento dal codice: blocca la PR (1), avviso nel deploy (0)", async () => {
    const site = { pages: { "a.html": "<p>Arriva con I-19.</p>" }, files: { "src/a.md": "Arriva con I-19." } };
    const pr = await outcome(PR, site);
    assert.deepEqual([pr.code, pr.report.errors.map((e) => [e.origin, e.where])], [1, [["codice", ["/a"]]]]);
    const deploy = await outcome(DEPLOY, site);
    assert.deepEqual([deploy.code, deploy.report.errors.length, deploy.report.warnings.length], [0, 0, 1]);
  });

  it("riferimento dai dati: avviso tracciabile con file, campo e testo (0)", async () => {
    const site = { files: { "src/data/cards.json": JSON.stringify({ x: { notes: ["Nota (issue #25)"] } }) } };
    for (const argv of [PR, DEPLOY]) {
      const { code, output, report } = await outcome(argv, site);
      assert.equal(code, 0);
      assert.deepEqual(report.warnings.map((w) => [w.origin, w.where, w.element, w.text]), [["dati", ["cards.json"], "x.notes[0]", "Nota (issue #25)"]]);
      assert.match(output, /\[dati\] .*issue #25.*cards\.json/);
    }
  });

  it("guasto: 2, anche nel deploy, mai scambiato per un controllo superato", async () => {
    const broken = [
      [{ pages: {} }, /nessuna pagina/],
      [{ without: ["cards"] }, /cards\.json assente/],
      [{ files: { "src/data/catalog.json": "{non valido" } }, /JSON/],
    ];
    for (const [site, reason] of broken) {
      for (const argv of [PR, DEPLOY]) {
        const { code, output, report } = await outcome(argv, site);
        assert.equal(code, 2);
        assert.match(output, /NON COMPLETATO/);
        assert.equal(report.completed, false);
        assert.match(report.error, reason);
        assert.equal(report.errors, undefined);
      }
    }
  });

  it("workflow: la PR si ferma; il deploy prosegue ma segnala il guasto", () => {
    const step = (file, name) => {
      const yml = readFileSync(new URL(`../.github/workflows/${file}`, import.meta.url), "utf-8").replace(/\r/g, "");
      const at = yml.indexOf(`- name: ${name}\n`);
      assert.ok(at > 0, name);
      return yml.slice(at).split(/\n\s*\n/)[0];
    };
    const pr = step("pr-check.yml", "Riferimenti interni nelle pagine generate");
    assert.match(pr, /run: node scripts\/check-internal-refs\.mjs --site dist\/observable$/);
    assert.doesNotMatch(pr, /continue-on-error|--deploy|\|\| true|\bif:/);
    const deploy = step("deploy.yml", "Riferimenti interni nelle pagine generate (avvisi)");
    assert.match(deploy, /id: internal_refs\n\s+continue-on-error: true\n\s+run: .* --deploy$/);
    const alert = step("deploy.yml", "Riferimenti interni — controllo non eseguito");
    assert.match(alert, /if: steps\.internal_refs\.outcome == 'failure'/);
    assert.match(alert, /::error::/);
  });
});

describe("eccezioni", () => {
  const f = { scope: "site", where: "/a", rule: "file", match: "x.json", severity: "error", origin: "codice", element: "testo", text: "x.json" };
  const ex = { scope: "site", where: "/a", rule: "file", text: "x.json", reason: "nome del file aperto da scaricare" };
  it("puntuali: valgono per pagina, testo e regola esatti", () => {
    assert.deepEqual(evaluate([f], { scope: "site", exceptions: [ex] }), { errors: [], warnings: [] });
    assert.equal(evaluate([f, { ...f, where: "/b" }], { scope: "site", exceptions: [ex] }).errors.length, 1);
  });
  it("senza motivo o non più usata: errore", () => {
    assert.deepEqual(evaluate([], { scope: "site", exceptions: [ex] }).errors.map((e) => e.rule), ["eccezione-non-usata"]);
    assert.ok(evaluate([f], { scope: "site", exceptions: [{ ...ex, reason: " " }] }).errors.some((e) => e.rule === "eccezione-incompleta"));
    assert.deepEqual(evaluate([], { scope: "sources", exceptions: [ex] }).errors, [], "si valuta solo nel suo controllo");
  });
  it("oggi nessuna eccezione è necessaria", () => assert.deepEqual(EXCEPTIONS, []));
});
