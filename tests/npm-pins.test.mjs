/**
 * Test per scripts/npm-pins.mjs — import npm: a versione bloccata (R-11, U-02).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { listVersions, parseEntry, readPins, seed, update, verify } from "../scripts/npm-pins.mjs";

function fixture(packages = { "@observablehq/plot": "0.6.19", d3: "7.9.2" }) {
  const root = mkdtempSync(join(tmpdir(), "pins-"));
  writeFileSync(join(root, "npm-pins.json"), JSON.stringify({ packages }), "utf-8");
  return root;
}
const cache = (root) => join(root, "src/.observablehq/cache/_npm");

test("parseEntry: nomi con scope e versioni esatte", () => {
  assert.deepEqual(parseEntry("@observablehq/plot@0.6.19"), { name: "@observablehq/plot", version: "0.6.19" });
  assert.deepEqual(parseEntry("d3@7.9.2"), { name: "d3", version: "7.9.2" });
  assert.equal(parseEntry("d3@latest"), null);
  assert.equal(parseEntry("d3"), null);
});

test("seed dichiara solo le versioni bloccate e toglie le altre", () => {
  const root = fixture();
  mkdirSync(join(cache(root), "@observablehq/plot@0.6.20"), { recursive: true });
  mkdirSync(join(cache(root), "leaflet@1.9.4"), { recursive: true });
  const result = seed(root);
  assert.deepEqual(result, { pinned: 2, removed: 2 });
  assert.deepEqual(listVersions(cache(root)), ["@observablehq/plot@0.6.19", "d3@7.9.2"]);
  rmSync(root, { recursive: true, force: true });
});

test("verify: una versione risolta dal registro o non bloccata rende rosso il build", () => {
  const root = fixture();
  const dist = join(root, "dist");
  seed(root);
  mkdirSync(join(dist, "_npm/d3@7.9.2"), { recursive: true });
  assert.deepEqual(verify(dist, root), []);
  mkdirSync(join(cache(root), "react@19.3.1"), { recursive: true });
  mkdirSync(join(dist, "_npm/@observablehq/plot@0.6.20"), { recursive: true });
  const errors = verify(dist, root);
  assert.ok(errors.some((e) => /react@19\.3\.1 non bloccato/.test(e)));
  assert.ok(errors.some((e) => /plot@0\.6\.20 diverso dalla versione bloccata 0\.6\.19/.test(e)));
  rmSync(root, { recursive: true, force: true });
});

test("readPins: senza file o con un intervallo non c'è blocco", () => {
  const root = mkdtempSync(join(tmpdir(), "pins-"));
  assert.throws(() => readPins(root), /npm-pins\.json assente/);
  writeFileSync(join(root, "npm-pins.json"), JSON.stringify({ packages: { d3: "^7" } }), "utf-8");
  assert.throws(() => readPins(root), /non ha una versione esatta/);
  rmSync(root, { recursive: true, force: true });
});

test("update riscrive i pin dalle versioni risolte, in ordine", () => {
  const root = fixture({});
  mkdirSync(join(cache(root), "d3@7.9.2"), { recursive: true });
  mkdirSync(join(cache(root), "@observablehq/plot@0.6.19"), { recursive: true });
  update(root);
  const doc = JSON.parse(readFileSync(join(root, "npm-pins.json"), "utf-8"));
  assert.deepEqual(Object.keys(doc.packages), ["@observablehq/plot", "d3"]);
  mkdirSync(join(cache(root), "d3@7.9.3"), { recursive: true });
  assert.throws(() => update(root), /in due versioni/);
  rmSync(root, { recursive: true, force: true });
});

test("il repository blocca le versioni degli import npm: (R-11)", () => {
  const pins = readPins();
  for (const name of ["@observablehq/plot", "d3", "htl", "topojson-client"]) {
    assert.ok(name in pins, `${name} non bloccato`);
  }
  assert.ok(existsSync("npm-pins.json"));
});

test("seed: cartella npm pulita a ogni build, nessun byte riusato anche alla versione bloccata (R-11)", () => {
  const root = fixture();
  const file = join(cache(root), "d3@7.9.2", "_esm.js");
  mkdirSync(join(cache(root), "d3@7.9.2"), { recursive: true });
  writeFileSync(file, "/* ALTERATO */", "utf-8");
  seed(root);
  assert.ok(!existsSync(file), "il file in cache alla versione bloccata va riscaricato e verificato");
  assert.deepEqual(listVersions(cache(root)), ["@observablehq/plot@0.6.19", "d3@7.9.2"]);
  rmSync(root, { recursive: true, force: true });
});
