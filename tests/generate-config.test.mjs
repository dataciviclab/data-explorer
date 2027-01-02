/**
 * Test per scripts/generate-config.mjs — resolveThemePages (sidebar dinamica).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  dataSource,
  installedSnapshot,
  interpreters,
  readSnapshotData,
  resolveThemePages,
  withProjectsSection,
  withInstitutionalSections,
} from "../scripts/generate-config.mjs";

describe("resolveThemePages()", () => {
  const themes = [
    {
      slug: "sanita",
      name: "Sanità",
      datasets: ["farmacie", "personale-ssn"],
    },
    { slug: "vuoto", name: "Tema vuoto", datasets: ["solo-senza-pagina"] },
  ];

  it("include solo i dataset con pagina e ometti i temi vuoti", () => {
    const pages = resolveThemePages(themes, (slug) => slug === "farmacie");
    assert.equal(pages.length, 1);
    assert.equal(pages[0].name, "Sanità");
    assert.deepEqual(pages[0].pages.map((p) => p.path), ["/dataset/farmacie"]);
  });

  it("non crea sezioni per temi senza dataset con pagina o scheda", () => {
    const pages = resolveThemePages(themes, () => false);
    assert.deepEqual(pages, []);
  });

  it("mette in sidebar i dataset con sola scheda, con la loro URL", () => {
    const pages = resolveThemePages(themes, () => false, {
      hasCard: (slug) => slug === "farmacie",
      readName: () => "Farmacie",
    });
    assert.equal(pages.length, 1);
    assert.deepEqual(pages[0].pages, [{ name: "Farmacie", path: "/schede/farmacie" }]);
  });

  it("rende la sezione cliccabile quando esiste la pagina del tema", () => {
    const pages = resolveThemePages(themes, (slug) => slug === "farmacie", {
      hasThemePage: (slug) => slug === "sanita",
    });
    assert.equal(pages[0].path, "/temi/sanita");
    assert.equal(pages[0].collapsible, true);
  });

  it("non mette path se la pagina del tema non esiste", () => {
    const pages = resolveThemePages(themes, (slug) => slug === "farmacie");
    assert.equal(pages[0].path, undefined);
  });
});

describe("withProjectsSection()", () => {
  it("antepone una sola voce Progetti quando l'indice esiste", () => {
    const pages = withProjectsSection([{ name: "Sanità" }], true);
    assert.deepEqual(pages[0], { name: "Progetti", path: "/progetti/" });
    assert.equal(pages.length, 2);
  });

  it("non tocca la sidebar quando l'indice non esiste", () => {
    const pages = withProjectsSection([{ name: "Sanità" }], false);
    assert.deepEqual(pages, [{ name: "Sanità" }]);
  });
});

describe("withInstitutionalSections()", () => {
  const all = () => true;
  const docs = [{ title: "Glossario", path: "/metodo/documentazione/glossario" }];

  it("aggiunge in coda Il Lab e Metodo senza toccare le sezioni esistenti", () => {
    const base = [{ name: "Progetti", path: "/progetti/" }];
    const out = withInstitutionalSections(base, all, docs);
    assert.deepEqual(out[0], base[0]);
    assert.deepEqual(out.slice(1).map((s) => s.name), ["Il Lab", "Metodo"]);
    assert.deepEqual(out[2].pages.map((p) => p.path), [
      "/metodo/",
      "/metodo/documentazione/",
      "/metodo/documentazione/glossario",
    ]);
  });

  it("omette le pagine assenti e le sezioni vuote", () => {
    const out = withInstitutionalSections([], (p) => p === "/chi-siamo");
    assert.equal(out.length, 1);
    assert.deepEqual(out[0].pages, [{ name: "Chi siamo", path: "/chi-siamo" }]);
    assert.deepEqual(withInstitutionalSections([], () => false), []);
  });

  it("non elenca le guide se manca l'indice della documentazione", () => {
    const out = withInstitutionalSections([], (p) => p === "/metodo", docs);
    assert.deepEqual(out[0].pages.map((p) => p.path), ["/metodo/"]);
  });
});

// U-02 lotto C: config dai file dello snapshot, senza Python né cache OF.
describe("sorgente dei dati (U-02, lotto C)", () => {
  it("snapshot è la sorgente predefinita; --loaders solo esplicito", () => {
    assert.equal(dataSource([]), "snapshot");
    assert.equal(dataSource(["--loaders"]), "loaders");
  });

  it("con lo snapshot il config non esegue loader .py", () => {
    assert.deepEqual(interpreters("snapshot", "python3"), { ".py": null });
    assert.deepEqual(interpreters("loaders", "py -3"), {
      ".py": ["py", "-3", "scripts/run_loader.py"],
    });
  });

  it("readSnapshotData legge solo il file statico e fallisce se manca, senza ripieghi", () => {
    const root = mkdtempSync(join(tmpdir(), "cfg-"));
    mkdirSync(join(root, "src/data"), { recursive: true });
    mkdirSync(join(root, "src/.observablehq/cache/data"), { recursive: true });
    // la cache OF e il loader esistono, ma non devono essere usati
    writeFileSync(join(root, "src/.observablehq/cache/data/catalog.json"), "{\"da\": \"cache\"}");
    writeFileSync(join(root, "src/data/catalog.json.py"), "raise SystemExit(1)\n");
    assert.throws(() => readSnapshotData("catalog.json", root), /src\/data\/catalog\.json assente: installare lo snapshot/);
    writeFileSync(join(root, "src/data/catalog.json"), "{\"da\": \"snapshot\"}");
    assert.deepEqual(readSnapshotData("catalog.json", root), { da: "snapshot" });
    rmSync(root, { recursive: true, force: true });
  });

  it("package.json: prebuild e predev usano check, non ensure-cards/ensure-projects", () => {
    const { scripts } = JSON.parse(readFileSync("package.json", "utf-8"));
    for (const hook of ["prebuild", "predev", "prepreview"]) {
      assert.equal(scripts[hook], "node scripts/snapshot-site.mjs check");
    }
    for (const name of ["build", "dev", "preview"]) {
      assert.ok(!/ensure-|--loaders|python/i.test(scripts[name]), `${name} non deve eseguire Python o loader`);
    }
    assert.match(scripts.build, /npm-pins\.mjs seed && node --import \.\/scripts\/npm-guard\.mjs \S+observable\.js build && node scripts\/npm-pins\.mjs verify/);
  });

  it("generate-config senza snapshot installato esce con errore e PYTHON3=false non viene chiamato", () => {
    const root = mkdtempSync(join(tmpdir(), "cfg-"));
    let failed = false;
    try {
      execFileSync(process.execPath, ["-e", `
        import(${JSON.stringify(new URL("../scripts/generate-config.mjs", import.meta.url).href)})
          .then((m) => m.readSnapshotData("themes.json", ${JSON.stringify(root)}));
      `], { stdio: "pipe", env: { ...process.env, PYTHON3: "false" } });
    } catch (error) {
      failed = true;
      assert.match(String(error.stderr), /themes\.json assente/);
    }
    assert.ok(failed);
    rmSync(root, { recursive: true, force: true });
  });
});

describe("snapshot installato nel config (footer)", () => {
  it("legge lo SHA da .snapshot/installed.json e fallisce se manca o non è valido", () => {
    const root = mkdtempSync(join(tmpdir(), "cfg-"));
    assert.throws(() => installedSnapshot(root), /installed\.json assente/);
    mkdirSync(join(root, ".snapshot"));
    writeFileSync(join(root, ".snapshot/installed.json"), JSON.stringify({ sha: "main" }));
    assert.throws(() => installedSnapshot(root), /SHA non valido/);
    writeFileSync(join(root, ".snapshot/installed.json"), JSON.stringify({ sha: "a".repeat(40), files: 3 }));
    assert.deepEqual(installedSnapshot(root), { sha: "a".repeat(40) });
    rmSync(root, { recursive: true, force: true });
  });
});
