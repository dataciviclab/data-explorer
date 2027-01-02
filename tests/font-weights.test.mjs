/**
 * Pesi tipografici: quelli usati devono corrispondere a quelli caricati.
 *
 * Se il CSS chiede un grassetto che non c'è, il browser lo imita ingrossando il
 * carattere e i testi sembrano avere un alone. È successo con IBM Plex Mono 600.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { FONTS } from "../scripts/inject-head.mjs";

const SRC = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "src");
const FAMIGLIE = ["IBM Plex Sans", "IBM Plex Mono"];

/** Da qui in su il browser imita il grassetto, se il file caricato è più leggero. */
const GRASSETTO = 600;

/** Pesi che il browser applica da solo: `strong`, `th`, `h1`-`h6` e `strong` annidati. */
const PREDEFINITI = [400, 700, 900];

/** Pesi senza un file proprio, resi con il più vicino come nel prototipo. */
const AMMESSI = { "IBM Plex Sans": { 900: 700 }, "IBM Plex Mono": { 700: 600, 900: 600 } };

const NOMI = { normal: 400, bold: 700 };

/** Pesi scritti in un sorgente: `font-weight`, `fontWeight` e la scorciatoia `font`. */
function pesiUsati(testo) {
  const pulito = testo.replace(/\/\*[\s\S]*?\*\//g, "");
  const pesi = new Set();
  for (const re of [
    /font-?weight["']?\s*[:=]\s*["']?(\d{3}|normal|bold)\b/gi,
    /\bfont:\s*(?:italic\s+)?(\d{3}|bold)\s/gi,
  ]) {
    for (const [, valore] of pulito.matchAll(re)) pesi.add(NOMI[valore.toLowerCase()] ?? Number(valore));
  }
  return pesi;
}

/** Peso scelto dal browser tra quelli caricati (CSS Fonts, «font-weight matching»). */
function pesoReso(chiesto, caricati) {
  const su = caricati.filter((p) => p > chiesto).sort((a, b) => a - b);
  const giu = caricati.filter((p) => p < chiesto).sort((a, b) => b - a);
  if (caricati.includes(chiesto)) return chiesto;
  if (chiesto >= 400 && chiesto <= 500) {
    return [...su.filter((p) => p <= 500), ...giu, ...su.filter((p) => p > 500)][0];
  }
  return (chiesto < 400 ? [...giu, ...su] : [...su, ...giu])[0];
}

/** Usi senza un file corrispondente: `famiglia peso (dove)`. */
function scoperti(usi, fonts) {
  const out = [];
  for (const famiglia of FAMIGLIE) {
    const caricati = fonts.filter(([f]) => f === famiglia).map(([, peso]) => peso);
    for (const [peso, dove] of usi) {
      const reso = pesoReso(peso, caricati);
      const imitato = peso >= GRASSETTO && reso < GRASSETTO;
      if (imitato || (reso !== peso && AMMESSI[famiglia][peso] !== reso)) out.push(`${famiglia} ${peso} (${dove})`);
    }
  }
  return out;
}

/** CSS, moduli e pagine del sito, senza la cache di Observable e i dati generati. */
function sorgenti() {
  return readdirSync(SRC, { recursive: true })
    .map((nome) => nome.replaceAll("\\", "/"))
    .filter((nome) => /\.(css|js|md)$/.test(nome) && !/^(\.observablehq|data)\//.test(nome));
}

/** Peso → primo file che lo usa. Una regola può valere per entrambi i caratteri. */
function usiDelSito() {
  const usi = new Map(PREDEFINITI.map((peso) => [peso, "predefinito del browser"]));
  for (const nome of sorgenti()) {
    for (const peso of pesiUsati(readFileSync(join(SRC, nome), "utf8"))) {
      if (!usi.has(peso)) usi.set(peso, nome);
    }
  }
  return usi;
}

describe("pesi tipografici usati e caricati", () => {
  it("ogni peso usato nel sito ha il suo file", () => {
    const usi = usiDelSito();
    assert.ok(usi.has(500) && usi.has(600), "la lettura dei sorgenti non trova i pesi");
    assert.deepEqual(scoperti(usi, FONTS), []);
  });

  it("ogni font dichiarato esiste in src/fonts, senza file in più", () => {
    for (const [, , file] of FONTS) assert.ok(existsSync(join(SRC, "fonts", file)), file);
    const presenti = readdirSync(join(SRC, "fonts")).filter((f) => f.endsWith(".woff2"));
    assert.deepEqual(presenti.sort(), FONTS.map(([, , file]) => file).sort());
  });

  it("il nome del file corrisponde a famiglia e peso", () => {
    for (const [famiglia, peso, file] of FONTS) {
      assert.equal(file, `${famiglia.toLowerCase().replaceAll(" ", "-")}-latin-${peso}-normal.woff2`);
    }
  });

  it("segnala un grassetto senza file, come prima della correzione", () => {
    const prima = FONTS.filter(([f, p]) => !(f === "IBM Plex Mono" && p === 600));
    assert.deepEqual(scoperti(new Map([[600, "x.css"]]), prima), ["IBM Plex Mono 600 (x.css)"]);
    const senza700 = FONTS.filter(([f, p]) => !(f === "IBM Plex Sans" && p === 700));
    assert.deepEqual(scoperti(new Map([[700, "x.css"]]), senza700), ["IBM Plex Sans 700 (x.css)"]);
    assert.deepEqual(scoperti(new Map([[300, "x.css"]]), FONTS).length, 2);
  });

  it("legge i pesi da CSS, grafici e scorciatoia font", () => {
    const testo = `a{font-weight: 600} b{font: 500 11px/1.5 x} /* font-weight: 200 */ plot({fontWeight: 700}) <text font-weight="bold">`;
    assert.deepEqual([...pesiUsati(testo)].sort(), [500, 600, 700]);
  });
});
