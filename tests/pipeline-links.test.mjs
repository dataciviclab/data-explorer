import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { createMarkdownIt, parseMarkdown } from "../node_modules/@observablehq/framework/dist/markdown.js";
import { checkEntry, datasetName, fetchText, findProblems, readPages, report } from "../scripts/check-pipeline-links.mjs";
import { loadPipelines, mapErrors, pipelineLinks, pipelineUrl } from "../scripts/lib/pipeline-links.mjs";

const MAP = { farmacie: { repo: "dataset-incubator", path: "candidates/farmacie" }, camera_voti: { repo: "open-politica", path: "datasets/camera-voti" } };
const page = (body, slug = "farmacie") => `---\ndataset_slug: ${slug}\n---\n${body}\n`;
const yml = (name) => `root: "../../out"\ndataset:\n  # commento\n  name: "${name}"\n  years: [2026]\nraw:\n  sources:\n    - name: "altro"\n`;

describe("rendering dei link pipeline:", () => {
  const render = (text) => parseMarkdown(text, { md: createMarkdownIt({ markdownIt: pipelineLinks(MAP) }), path: "/dataset/x" }).body;

  it("produce un link normale nell'HTML e non tocca gli altri", () => {
    const html = render("- [Pipeline](pipeline:farmacie) · [Voti](pipeline:camera_voti) · [Fonte](https://example.org/a)");
    assert.match(html, /<a href="https:\/\/github\.com\/dataciviclab\/dataset-incubator\/tree\/main\/candidates\/farmacie">Pipeline<\/a>/);
    assert.match(html, /<a href="https:\/\/github\.com\/dataciviclab\/open-politica\/tree\/main\/datasets\/camera-voti">Voti<\/a>/);
    assert.match(html, /<a href="https:\/\/example\.org\/a">Fonte<\/a>/);
  });

  it("uno slug sconosciuto ferma il build", () => {
    assert.throws(() => render("[Pipeline](pipeline:ignoto)"), /pipeline:ignoto: dataset assente/);
    assert.throws(() => pipelineUrl("constructor", MAP), /assente/);
  });

  it("nelle pagine reali non resta nessun link pipeline: irrisolto", () => {
    const md = createMarkdownIt({ markdownIt: pipelineLinks() });
    for (const [file, text] of Object.entries(readPages())) {
      const { body } = parseMarkdown(text, { md, path: `/${file.replace(/^src\/|\.md$/g, "")}` });
      assert.ok(!body.includes("pipeline:"), file);
    }
  });

  it("il config generato usa il plugin", () => {
    const source = readFileSync(new URL("../scripts/generate-config.mjs", import.meta.url), "utf-8");
    assert.match(source, /markdownIt: pipelineLinks\(\)/);
  });
});

describe("controllo senza rete", () => {
  const ok = { "src/dataset/farmacie.md": page("[Pipeline](pipeline:farmacie)"), "src/cross-views/v.md": "[P](pipeline:camera_voti)" };

  it("pagine e mappa del repository sono coerenti", () => {
    assert.deepEqual(findProblems(readPages(), loadPipelines()), []);
    assert.deepEqual(findProblems(ok, MAP), []);
  });

  it("segnala indirizzo a mano, slug ignoto, link mancante e voce inutilizzata", () => {
    const problems = findProblems({
      "src/dataset/a.md": page("[Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/farmacie)"),
      "src/cross-views/b.md": "[P](pipeline:ignoto)",
    }, MAP).join("\n");
    assert.match(problems, /a\.md: indirizzo scritto a mano/);
    assert.match(problems, /a\.md: manca il link pipeline:farmacie/);
    assert.match(problems, /b\.md: pipeline:ignoto assente/);
    assert.match(problems, /camera_voti non è usato/);
  });

  it("rifiuta voci malformate", () => {
    assert.equal(mapErrors(MAP).length, 0);
    assert.equal(mapErrors({ a: { repo: "x" }, b: { repo: "../y", path: "datasets/b" }, c: { repo: "x", path: "../c" } }).length, 3);
  });
});

describe("controllo con rete (lettura simulata)", () => {
  const reader = (files) => async (url) => files[url.replace("https://raw.githubusercontent.com/dataciviclab/", "")] ?? null;

  it("legge dataset.name e non i nomi delle fonti", () => {
    assert.equal(datasetName(yml("farmacie")), "farmacie");
    assert.equal(datasetName("raw:\n  name: x\n"), null);
  });

  it("valido solo se il dataset.yml dichiara quello slug", async () => {
    const at = "dataset-incubator/main/candidates/farmacie/dataset.yml";
    assert.deepEqual(await checkEntry("farmacie", MAP.farmacie, undefined, reader({ [at]: yml("farmacie") })), { status: "ok" });
    assert.equal((await checkEntry("farmacie", MAP.farmacie, undefined, reader({ [at]: yml("altro") }))).status, "outdated");
  });

  it("propone la nuova cartella solo se verificata, anche se la vecchia esiste ancora", async () => {
    const files = { "dataset-incubator/main/candidates/farmacie/dataset.yml": yml("farmacie"), "sanita/main/datasets/farmacie/dataset.yml": yml("farmacie") };
    assert.deepEqual(await checkEntry("farmacie", MAP.farmacie, "sanita", reader(files)), { status: "outdated", found: { repo: "sanita", path: "datasets/farmacie" } });
    assert.deepEqual(await checkEntry("farmacie", MAP.farmacie, "altrove", reader(files)), { status: "outdated", repo: "altrove" });
  });

  it("solo 404 e 410 dicono che il file non esiste; il resto è indisponibilità, dopo un nuovo tentativo", async () => {
    const at = (status) => ({ wait: 0, get: async () => new Response(null, { status }) });
    for (const status of [404, 410]) assert.equal(await fetchText("u", at(status)), null);
    for (const status of [403, 429, 500, 502, 503]) await assert.rejects(fetchText("u", at(status)), new RegExp(`HTTP ${status}`));
    const dns = Object.assign(new TypeError("fetch failed"), { cause: { code: "ENOTFOUND" } });
    await assert.rejects(fetchText("u", { wait: 0, get: async () => { throw dns; } }), /ENOTFOUND/);
    await assert.rejects(fetchText("u", { wait: 0, get: async () => { throw new DOMException("timeout", "TimeoutError"); } }), /timeout/);
    let calls = 0;
    const flaky = async () => { calls += 1; return calls === 1 ? new Response(null, { status: 503 }) : new Response("ok"); };
    assert.equal(await fetchText("u", { wait: 0, get: flaky }), "ok");
  });

  it("rete assente: non verificato; rete caduta durante la ricerca: il link resta rotto", async () => {
    const down = async () => { throw new Error("HTTP 503"); };
    assert.deepEqual(await checkEntry("farmacie", MAP.farmacie, undefined, down), { status: "unverified", error: "HTTP 503" });
    const half = async (url) => { if (url.includes("/candidates/farmacie/")) return null; throw new Error("HTTP 429"); };
    assert.deepEqual(await checkEntry("farmacie", MAP.farmacie, undefined, half), { status: "broken", repo: "dataset-incubator", error: "HTTP 429" });
  });

  it("il riepilogo separa rotti e non verificati", () => {
    const { groups, total } = report(MAP, { farmacie: { status: "broken", repo: "x" }, camera_voti: { status: "unverified", error: "HTTP 503" } });
    assert.deepEqual(groups.map((g) => [g.status, g.lines.length]), [["broken", 1], ["unverified", 1]]);
    assert.equal(total, "0 verificati, 1 rotti, 0 da aggiornare, 1 non verificati");
  });

  it("nel workflow giornaliero il passo non blocca mai", () => {
    const yaml = readFileSync(new URL("../.github/workflows/editorial-coverage.yml", import.meta.url), "utf-8");
    assert.match(yaml, /- name: Pipeline links[^\n]*\n\s+continue-on-error: true\n/);
  });
});
