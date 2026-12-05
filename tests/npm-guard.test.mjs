/**
 * Test per scripts/npm-guard.mjs — nessuna risoluzione flottante nel build
 * (R-11, finding M1 della review indipendente).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DCL_NPM_GUARD_TEST = "1"; // importare senza attivare la guardia sul processo dei test
const { checkIntegrity, decide, installGuard, parseCdnSpec, sha256 } = await import("../scripts/npm-guard.mjs");

const PINS = { "d3-array": "3.2.5", "@observablehq/plot": "0.6.19" };

test("parseCdnSpec: solo versioni esatte, con scope e percorso", () => {
  assert.deepEqual(parseCdnSpec("@observablehq/plot@0.6.19/+esm"), { name: "@observablehq/plot", version: "0.6.19", path: "/+esm" });
  assert.equal(parseCdnSpec("d3-array@latest/+esm"), null);
  assert.equal(parseCdnSpec("d3-array@^3.2.5/+esm"), null);
});

test("il registro npm è sempre vietato, anche se restituirebbe la versione bloccata (prova d3-array@latest)", () => {
  for (const url of [
    "https://registry.npmjs.org/d3-array/latest",
    "https://registry.npmjs.org/d3-array",
    "https://registry.npmjs.org/@observablehq%2fplot",
  ]) {
    const verdict = decide(url, PINS);
    assert.equal(verdict.allow, false);
    assert.match(verdict.reason, /^R-11: risoluzione dal registro npm vietata nel build/);
  }
});

test("jsDelivr: solo la versione bloccata, dirette e indirette", () => {
  assert.deepEqual(decide("https://cdn.jsdelivr.net/npm/d3-array@3.2.5/+esm", PINS), { allow: true, spec: "d3-array@3.2.5/+esm" });
  assert.equal(decide("https://cdn.jsdelivr.net/npm/@observablehq/plot@0.6.19/package.json", PINS).allow, true);
  assert.match(decide("https://cdn.jsdelivr.net/npm/d3-array@3.2.6/+esm", PINS).reason, /non è la versione bloccata \(3\.2\.5\)/);
  assert.match(decide("https://cdn.jsdelivr.net/npm/d3-shape@3.2.1/+esm", PINS).reason, /nessun pin/);
  assert.match(decide("https://cdn.jsdelivr.net/npm/d3-array@latest/+esm", PINS).reason, /senza versione esatta/);
  assert.match(decide("https://example.org/x.js", PINS).reason, /host non ammesso/);
});

test("integrità: sha256 dei byte del CDN registrato e uguale", () => {
  const bytes = Buffer.from("export default 1;");
  const integrity = { "d3-array@3.2.5/+esm": sha256(bytes) };
  assert.equal(checkIntegrity("d3-array@3.2.5/+esm", bytes, integrity), null);
  assert.match(checkIntegrity("d3-array@3.2.5/+esm", Buffer.from("alterato"), integrity), /scaricato con sha256/);
  assert.match(checkIntegrity("d3-array@3.2.5/package.json", bytes, integrity), /senza sha256 registrato/);
});

test("installGuard: violazioni registrate e richieste bloccate senza rete; download conforme passa", async () => {
  const dir = mkdtempSync(join(tmpdir(), "guard-"));
  const body = Buffer.from("export default 1;");
  const pinsFile = join(dir, "npm-pins.json");
  writeFileSync(pinsFile, JSON.stringify({ packages: PINS, integrity: { "d3-array@3.2.5/+esm": sha256(body) } }));
  const calls = [];
  const realFetch = async (url) => {
    calls.push(String(url));
    return new Response(body, { status: 200, headers: { "content-type": "application/javascript" } });
  };
  const original = globalThis.fetch;
  try {
    const state = installGuard({ pinsFile, realFetch });
    await assert.rejects(globalThis.fetch("https://registry.npmjs.org/d3-array/latest"), /registro npm vietata/);
    const ok = await globalThis.fetch("https://cdn.jsdelivr.net/npm/d3-array@3.2.5/+esm");
    assert.equal(await ok.text(), "export default 1;");
    assert.deepEqual(calls, ["https://cdn.jsdelivr.net/npm/d3-array@3.2.5/+esm"], "il registro non viene mai contattato");
    assert.equal(state.violations.length, 1);
  } finally {
    globalThis.fetch = original;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("modalità record: registra lo sha256 dei download senza divieti", async () => {
  const body = Buffer.from("x");
  const original = globalThis.fetch;
  try {
    const state = installGuard({ mode: "record", realFetch: async () => new Response(body, { status: 200 }) });
    await globalThis.fetch("https://cdn.jsdelivr.net/npm/d3-array@3.2.5/+esm");
    assert.deepEqual(state.recorded, { "d3-array@3.2.5/+esm": sha256(body) });
  } finally {
    globalThis.fetch = original;
  }
});

test("il repository registra l'integrità di ogni pacchetto scaricato (R-11)", async () => {
  const { readIntegrity, readPins } = await import("../scripts/npm-pins.mjs");
  const integrity = readIntegrity();
  const pins = readPins();
  assert.ok(Object.keys(integrity).length > 0);
  for (const spec of Object.keys(integrity)) {
    const cdn = parseCdnSpec(spec);
    assert.ok(cdn && pins[cdn.name] === cdn.version, `${spec} non corrisponde a un pin`);
  }
});
