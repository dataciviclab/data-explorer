import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { pageExistsIn, validateMap } from "../scripts/check-url-map.mjs";
import { MIGRATED } from "../src/import/i18n/routes.js";

const exists = (set) => (to) => set.has(to);
const entry = (from, to, status = "unchanged") => ({ from, to, status });

test("mappa coerente: nessun errore", () => {
  const map = { _meta: { baseline: { measured: 2 } }, entries: [entry("/a/", "/a"), entry("/b/", "/b")] };
  const r = validateMap(map, { destExists: exists(new Set(["/a", "/b"])) });
  assert.deepEqual(r.errors, []);
});

test("segnala destinazioni inesistenti, duplicati e collisioni", () => {
  const map = {
    entries: [entry("/a/", "/x"), entry("/a/", "/x"), entry("/b/", "/x"), entry("/c/", "/manca")],
  };
  const r = validateMap(map, { destExists: exists(new Set(["/x"])) });
  assert.ok(r.errors.some((e) => e.includes("origine duplicata")));
  assert.ok(r.errors.some((e) => e.includes("collisione su /x")));
  assert.ok(r.errors.some((e) => e.includes("/c/ → /manca")));
});

test("più origini 'merged' sulla stessa destinazione non sono una collisione", () => {
  const map = { entries: [entry("/a/", "/x", "merged"), entry("/b/", "/x", "merged")] };
  assert.deepEqual(validateMap(map, { destExists: exists(new Set(["/x"])) }).errors, []);
});

test("decision-needed è un avviso, non un errore, e non richiede la pagina", () => {
  const map = { entries: [entry("/a/", "/proposta", "decision-needed")] };
  const r = validateMap(map, { destExists: exists(new Set()) });
  assert.deepEqual(r.errors, []);
  assert.equal(r.warnings.length, 1);
});

test("il numero di URL deve coincidere con la baseline misurata", () => {
  const map = { _meta: { baseline: { measured: 3 } }, entries: [entry("/a/", "/a")] };
  assert.ok(validateMap(map, { destExists: () => true }).errors.some((e) => e.includes("misurati")));
});

test("stato non valido e destinazione mancante sono errori", () => {
  const map = { entries: [{ from: "/a/", status: "boh", to: "/a" }, { from: "/b/", status: "unchanged" }] };
  const r = validateMap(map, { destExists: () => true });
  assert.ok(r.errors.some((e) => e.includes("stato non valido")));
  assert.ok(r.errors.some((e) => e.includes("destinazione mancante")));
});

test("pagina unificata: destinazione valida solo per gli slug migrati, nelle due lingue", () => {
  const exists = pageExistsIn(fileURLToPath(new URL("..", import.meta.url)));
  for (const slug of MIGRATED) for (const base of ["/catalogo/", "/en/catalog/"]) assert.ok(exists(base + slug), base + slug);
  for (const to of ["/catalogo/anac-bandi-gara", "/en/catalog/anac-bandi-gara", "/catalogo/inesistente"]) assert.equal(exists(to), false, to);
});
