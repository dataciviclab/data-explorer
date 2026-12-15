/**
 * Regola dell'allowlist NEUTRAL (U-05, follow-up della review di DE#362):
 * solo nomi propri, identificatori e termini tecnici, mai prosa.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NEUTRAL_ENTRIES, NEUTRAL_HOME, NEUTRAL_INSTITUTIONAL } from "./i18n-neutral.mjs";

// Parole italiane comuni: la loro presenza indica una frase, non un termine.
const PROSE = new Set(["di", "il", "lo", "la", "le", "gli", "i", "un", "una", "per", "con", "che", "del", "della", "dei", "delle", "e", "è", "non", "sono", "nel", "nella", "da", "al", "alla", "su", "come"]);

describe("allowlist NEUTRAL", () => {
  const categorized = new Map(NEUTRAL_ENTRIES);

  it("ogni voce ammessa nei test di parità ha una categoria documentata", () => {
    for (const value of [...NEUTRAL_HOME, ...NEUTRAL_INSTITUTIONAL]) {
      assert.ok(categorized.has(value), `voce senza categoria: ${value}`);
    }
  });

  it("nessuna voce è prosa: al massimo sei parole e nessuna parola italiana comune", () => {
    for (const [value, category] of NEUTRAL_ENTRIES) {
      const words = value.split(/\s+/).filter((w) => /[\p{L}]/u.test(w));
      assert.ok(words.length <= 6, `${category} troppo lunga: ${value}`);
      for (const word of words) assert.ok(!PROSE.has(word.toLowerCase()), `${category} con parola di frase «${word}»: ${value}`);
    }
  });
});
