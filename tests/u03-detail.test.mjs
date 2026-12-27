import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { pageState } from "../src/import/explorer.js";
import { projectIndicators, relatedProjects } from "../src/import/project-detail.js";

describe("pageState()", () => {
  it("distingue pagina, scheda e assenza di scheda", () => {
    assert.equal(pageState({ has_page: true, url_slug: "x" }).kind, "page");
    assert.equal(pageState({ has_card: true, url_slug: "x" }).kind, "card");
    assert.deepEqual(pageState({}), { kind: "none", label: "Senza scheda" });
  });
});

describe("projectIndicators()", () => {
  it("usa solo valori del registro e trattini per i mancanti", () => {
    const ind = Object.fromEntries(projectIndicators({ n_datasets: 3, sources: ["a"], analyses: [] }, [{ published: true }, { published: false }]));
    assert.equal(ind["Dataset nel registro"], "3");
    assert.equal(ind["Pubblicati in Explorer"], "1");
    assert.equal(ind["Righe clean"], "—");
    assert.equal(ind["Periodo dichiarato"], "—");
    assert.equal(ind.Fonti, "1");
  });
});

describe("relatedProjects()", () => {
  it("stesso dominio, attivi, escluso il progetto, massimo 4", () => {
    const all = [{ slug: "p", domain: "d", status: "active" }, ...Array.from({ length: 6 }, (_, i) => ({ slug: `q${i}`, domain: i === 5 ? "x" : "d", status: i === 0 ? "reference" : "active" }))];
    const rel = relatedProjects(all[0], all);
    assert.equal(rel.length, 4);
    assert.ok(rel.every((p) => p.slug !== "p" && p.domain === "d" && p.status === "active"));
  });
});

describe("testi verificati", () => {
  it("Metodo cita il Radar delle fonti, non uno smoke test", () => {
    const md = readFileSync("src/metodo/index.md", "utf8");
    assert.match(md, /Radar delle fonti pubbliche/);
    assert.match(md, /source-observatory\/blob\/main\/\.github\/workflows\/radar\.yml/);
    assert.doesNotMatch(md, /[Ss]moke test settimanale/);
  });
});
