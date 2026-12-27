/**
 * Valori della mappa NUTS 3 che non hanno un'area disegnata, divisi per motivo.
 * Elenchi espliciti, nessuna categoria predefinita. Stessa regola di
 * `check-internal-refs.mjs`: un'incoerenza negli elenchi è un errore di codice e
 * fa fallire i test; un codice nuovo nei dati del giorno è solo un avviso nel
 * log, la nota sulla mappa non viene mostrata e il deploy prosegue.
 */
import { areeNuts3, valoriPerCodice } from "../src/import/blocks.js";

/**
 * Unità NUTS 2021 tolte dalla nostra geometria (docs/data-loader.md, «Asset
 * geografici»: 1.502 unità su 1.514): Canarie e territori francesi d'oltremare.
 */
export const TERRITORI_ESCLUSI = Object.freeze([
  "ES703", "ES704", "ES705", "ES706", "ES707", "ES708", "ES709",
  "FRY10", "FRY20", "FRY30", "FRY40", "FRY50",
]);

/**
 * Codici assenti dall'edizione 2021 e presenti nell'edizione NUTS 2024:
 * verificati uno per uno (40 su 40) il 22/12/2026 sul file ufficiale GISCO
 * NUTS 2024, livello 3. Quel file non è nel repository.
 */
export const ALTRA_EDIZIONE = Object.freeze([
  "DEG0Q", "DEG0R", "DEG0S", "DEG0T", "DEG0U", "DEG0V",
  "FI198", "FI199", "FI19A", "FI19B", "FI1C6", "FI1C7", "FI1DA", "FI1DB", "FI1DC",
  "LV00A", "LV00B", "LV00C",
  "NO072", "NO073", "NO083", "NO084", "NO085", "NO093", "NO094",
  "PT191", "PT192", "PT193", "PT194", "PT195", "PT196", "PT1A0", "PT1B0",
  "PT1C1", "PT1C2", "PT1C3", "PT1C4", "PT1D1", "PT1D2", "PT1D3",
]);

/** Codice Eurostat dei valori non attribuiti a un'area: paese + ZZZ. */
const NON_ATTRIBUITO = /^[A-Z]{2}ZZZ$/;

/** Incoerenze negli elenchi versionati (vuoto = coerenti). */
export function incoerenzeElenchi(nuts3, elenchi = { ALTRA_EDIZIONE, TERRITORI_ESCLUSI }) {
  const geometria = new Set(nuts3.features.map((f) => f.properties.id));
  const visti = new Map();
  const errori = [];
  for (const [nome, codici] of Object.entries(elenchi)) {
    for (const codice of codici) {
      if (visti.has(codice)) errori.push(visti.get(codice) === nome ? `${codice}: ripetuto in ${nome}` : `${codice}: in ${visti.get(codice)} e in ${nome}`);
      if (geometria.has(codice)) errori.push(`${codice}: in ${nome} ma presente nella geometria`);
      visti.set(codice, nome);
    }
  }
  return errori;
}

/** Conteggi dei valori presenti ma non disegnati, per motivo; `ignoti` = codici senza motivo noto. */
export function nonDisegnati(block, nuts3) {
  const disegnate = new Set(areeNuts3(nuts3).map((f) => f.properties.id)); // stessa inquadratura della mappa
  const geometria = new Set(nuts3.features.map((f) => f.properties.id));
  const conti = { totale: 0, altraEdizione: 0, esclusi: 0, fuori: 0, nonAttribuiti: 0, ignoti: [] };
  for (const codice of valoriPerCodice(block.data).keys()) {
    if (disegnate.has(codice)) continue;
    conti.totale += 1;
    if (geometria.has(codice)) conti.fuori += 1;
    else if (NON_ATTRIBUITO.test(codice)) conti.nonAttribuiti += 1;
    else if (TERRITORI_ESCLUSI.includes(codice)) conti.esclusi += 1;
    else if (ALTRA_EDIZIONE.includes(codice)) conti.altraEdizione += 1;
    else conti.ignoti.push(codice);
  }
  return conti;
}

/** Conteggi per la nota della pagina; con codici ignoti avvisa nel log e restituisce null: niente nota. */
export function conteggiPerNota(slug, block, nuts3, warn = console.warn) {
  const { ignoti, ...conti } = nonDisegnati(block, nuts3);
  if (!ignoti.length) return conti;
  const testo = `${slug}: mappa NUTS 3, codici con dato non classificati: ${ignoti.join(", ")}. Nota sui valori non disegnati omessa; aggiornare scripts/nuts3-non-disegnati.mjs`;
  // A capo prima: il build scrive l'avanzamento senza chiudere la riga, e
  // GitHub riconosce `::warning::` solo a inizio riga.
  warn(`\n${process.env.GITHUB_ACTIONS ? "::warning::" : "! "}${testo}`);
  return null;
}
