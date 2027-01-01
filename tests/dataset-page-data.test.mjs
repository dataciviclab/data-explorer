import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { catalogPath, datasetPageData } from "../scripts/dataset-page-data.mjs";
import { readLoaderData } from "../scripts/generate-config.mjs";

const SNAPSHOT = "src/data/catalog.json";
const CACHE = "src/.observablehq/cache/data/catalog.json";
const cartella = (t, files) => {
  const root = mkdtempSync(join(tmpdir(), "dcl-pagina-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [path, value] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(value));
  }
  return root;
};
const catalogo = (title) => ({ datasets: [{ url_slug: "prova", published: true, title, category: "x", tags: [] }] });
const cards = { prova: { blocks: [] } };

test("build con i loader: il catalogo della pagina unificata viene dalla cache", (t) => {
  const root = cartella(t, { "src/data/cards.json": cards, [CACHE]: catalogo("dalla cache") });
  assert.equal(catalogPath(root), CACHE);
  const data = datasetPageData("prova", "it", root);
  assert.equal(data.dataset.title, "dalla cache");
  assert.equal(data.snapshotAt, null);
});

test("snapshot installato: solo src/data, la cache non si legge mai", (t) => {
  const installed = { ".snapshot/installed.json": { generated_at: "2026-12-28T12:41:08Z" } };
  const root = cartella(t, { ...installed, "src/data/cards.json": cards, [SNAPSHOT]: catalogo("snapshot"), [CACHE]: catalogo("cache") });
  assert.equal(datasetPageData("prova", "it", root).dataset.title, "snapshot");
  const senza = cartella(t, { ...installed, "src/data/cards.json": cards, [CACHE]: catalogo("cache") });
  assert.throws(() => datasetPageData("prova", "it", senza), /ENOENT/);
});

// Un finto interprete al posto di Python: stampa il catalogo e conta le esecuzioni.
const interprete = (t, root) => {
  const stub = join(root, "stub.mjs");
  writeFileSync(stub, `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(join(root, "giri.txt"))}, "x"); process.stdout.write(${JSON.stringify(JSON.stringify(catalogo("dal loader")))});`);
  const prima = process.env.PYTHON3;
  process.env.PYTHON3 = `node ${stub}`;
  t.after(() => { if (prima === undefined) delete process.env.PYTHON3; else process.env.PYTHON3 = prima; });
  return () => (existsSync(join(root, "giri.txt")) ? readFileSync(join(root, "giri.txt"), "utf-8").length : 0);
};

test("--loaders, cache vuota: il loader gira una volta e il catalogo resta in cache per le pagine", (t) => {
  const root = cartella(t, { "src/data/cards.json": cards, "src/data/catalog.json.py": "" });
  const giri = interprete(t, root);
  readLoaderData("catalog.json", root);
  readLoaderData("catalog.json", root);
  assert.equal(giri(), 1);
  assert.equal(datasetPageData("prova", "it", root).dataset.title, "dal loader");
});

test("copertura della mappa provinciale dalla geometria registrata", (t) => {
  const card = { blocks: [{ type: "map", level: "province", year: 2023, data: [{ region: "TO", value: 1 }, { region: "Trento", value: 2 }, { region: "Inventata", value: 3 }] }] };
  const topo = { objects: { provinces: { geometries: [
    { properties: { prov_name: "Torino", prov_acr: "TO", prov_istat_code: "001" } },
    { properties: { prov_name: "Trento", prov_acr: "TN", prov_istat_code: "022" } },
  ] } } };
  const root = cartella(t, { "src/data/cards.json": { prova: card }, [SNAPSHOT]: catalogo("x"), "src/data/province.topojson": topo });
  const data = datasetPageData("prova", "it", root);
  assert.deepEqual(data.copertura[0], { n: 2, tot: 2, anno: 2023 });
});

test("--loaders, cache piena: il loader non gira e la cache non cambia", (t) => {
  const root = cartella(t, { "src/data/cards.json": cards, "src/data/catalog.json.py": "", [CACHE]: catalogo("dalla cache") });
  const giri = interprete(t, root);
  assert.equal(readLoaderData("catalog.json", root).datasets[0].title, "dalla cache");
  assert.equal(giri(), 0);
  assert.equal(datasetPageData("prova", "it", root).dataset.title, "dalla cache");
});
