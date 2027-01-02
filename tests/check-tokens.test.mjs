/**
 * Test di `scripts/check-tokens.mjs` sulla portabilità dei fine riga.
 *
 * Regressione trovata in review: il selettore cercato nel CSS contiene un
 * newline (`:root,\n[data-theme="light"] {`). Su un checkout Windows il file ha
 * CRLF, il selettore non combacia e il lint fallisce **con i token integri**.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TOKENS = join(ROOT, "src", "tokens.css");

/** I token definiti in un blocco, dopo normalizzazione dei fine riga. */
function definitiIn(testo, selettore) {
  const normalizzato = testo.replace(/\r\n/g, "\n");
  const i = normalizzato.indexOf(selettore);
  if (i === -1) return new Set();
  const fine = normalizzato.indexOf("\n}", i);
  const corpo = normalizzato.slice(i, fine === -1 ? undefined : fine);
  return new Set([...corpo.matchAll(/^\s*(--dcl-[a-z0-9-]+)\s*:/gm)].map((m) => m[1]));
}

const CHIARO = ':root,\n[data-theme="light"] {';
const SCURO = '[data-theme="dark"] {';

describe("check-tokens: normalizzazione dei fine riga", () => {
  const originale = readFileSync(TOKENS, "utf-8");

  it("con LF trova i blocchi", () => {
    const lf = originale.replace(/\r\n/g, "\n");
    assert.ok(definitiIn(lf, CHIARO).size > 0, "blocco chiaro non trovato (LF)");
    assert.ok(definitiIn(lf, SCURO).size > 0, "blocco scuro non trovato (LF)");
  });

  it("con CRLF trova gli stessi token", () => {
    // Simula un checkout Windows: ogni riga termina con CRLF.
    const crlf = originale.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    const chiaro = definitiIn(crlf, CHIARO);
    const scuro = definitiIn(crlf, SCURO);
    assert.ok(chiaro.size > 0, "blocco chiaro non trovato (CRLF)");
    assert.ok(scuro.size > 0, "blocco scuro non trovato (CRLF)");
    assert.equal(chiaro.size, definitiIn(originale, CHIARO).size);
    assert.equal(scuro.size, definitiIn(originale, SCURO).size);
  });

  it("i due temi definiscono gli stessi 70 token", () => {
    const chiaro = definitiIn(originale, CHIARO);
    const scuro = definitiIn(originale, SCURO);
    assert.equal(chiaro.size, 70);
    assert.deepEqual([...chiaro].sort(), [...scuro].sort());
  });

  it("la fascia KPI ha gli stessi colori nei due temi, quelli della fascia chiara", () => {
    const valori = (nome) => [...originale.matchAll(new RegExp(`^\\s*${nome}:\\s*(#[0-9A-F]{6});`, "gm"))].map((m) => m[1]);
    for (const [fascia, base] of [["--dcl-kpi-band-bg", "--dcl-band-ink-bg"], ["--dcl-kpi-band-fg", "--dcl-band-ink-fg"]]) {
      const chiaro = valori(base)[0];
      assert.deepEqual(valori(fascia), [chiaro, chiaro, chiaro], fascia);
    }
    for (const nome of ["border", "muted", "secondary"]) assert.equal(new Set(valori(`--dcl-band-ink-${nome}`)).size, 1, nome);
  });
});
