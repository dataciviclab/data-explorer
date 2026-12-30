/**
 * format-utils.js — Formattazione numeri e valute per lingua.
 *
 * Centralizza i pattern toLocaleString("it-IT") sparsi in tutte le pagine.
 * Pensate per template literal JS in Observable.
 *
 * U-05 (D-G): ultimo argomento facoltativo `locale` ("it" | "en"), predefinito
 * "it": le pagine italiane restano invariate; l'inglese usa `en-GB`.
 *
 * Uso:
 *   import { num, euro, euroCompact, pct, unit, tableFormat } from "../import/format-utils.js";
 */

import { intlLocale } from "./i18n/locale.js";

/** Formatta un numero intero con separatore migliaia italiano. */
export function num(x, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  // Math.round(-0.03) è -0, e -0 si formatta "-0": un tasso di -0,03 per 1.000
  // diventava "-0" in pagina.
  const arrotondato = Math.round(x);
  return (Object.is(arrotondato, -0) ? 0 : arrotondato).toLocaleString(intlLocale(locale));
}

/** Formatta un numero con decimali fissi. */
export function numFix(x, dec = 1, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  const v = Object.is(x, -0) ? 0 : x;
  return v.toLocaleString(intlLocale(locale), {
    minimumFractionDigits: dec,
    maximumFractionDigits: dec,
  });
}

/** Formatta un valore in euro. */
export function euro(x, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  return (locale === "en" ? "\u20AC" : "\u20AC ") + num(x, locale);
}

/** Formatta una percentuale (valore gia' in %, es. 75.8). */
export function pct(x, dec = 1, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  return numFix(x, dec, locale) + "%";
}

/** Formatta un numero con unita' di misura. */
export function unit(x, unita, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  return num(x, locale) + " " + unita;
}

/**
 * Factory per formattazione Inputs.table.
 * Progetta header leggibili e format function da una spec dichiarativa.
 *
 * @param {Object} spec — { nomeColonna: { label, fmt } | nomeColonna: "tipo" }
 *   tipi supportati: "num", "euro", "pct", "euroCompact", "string"
 * @returns {{ header: Object, format: Object }}
 *
 * @example
 * const { header, format } = tableFormat({
 *   regione: { label: "Regione", fmt: "string" },
 *   totale_ru_tonnellate: "num",
 *   quota_rd: "pct"
 * });
 * Inputs.table(data, { columns: [...], header, format });
 */
export function tableFormat(spec) {
  const header = {};
  const format = {};
  for (const [col, cfg] of Object.entries(spec)) {
    const label = typeof cfg === "string" ? col : (cfg.label || col);
    const fmt = typeof cfg === "string" ? cfg : (cfg.fmt || "num");
    const dec = typeof cfg === "object" ? cfg.decimals : undefined;
    header[col] = label;
    if (dec != null) {
      format[col] = (x) => (x != null ? numFix(x, dec) : "\u2014");
    } else {
      format[col] = FORMATTERS[fmt] || FORMATTERS.num;
    }
  }
  return { header, format };
}

// Mappa tipi -> formatter
const FORMATTERS = {
  num: (x) => (x != null ? num(x) : "\u2014"),
  euro: (x) => (x != null ? euro(x) : "\u2014"),
  pct: (x) => (x != null ? pct(x) : "\u2014"),
  euroCompact: (x) => (x != null ? euroCompact(x) : "\u2014"),
  string: (x) => (x != null ? String(x) : "\u2014"),
};

/** Formatta un importo in euro con arrotondamento compatto (Mln/Mld).
 * Supporta valori negativi: la soglia Mln/Mld usa il valore assoluto,
 * il segno viene preservato nella formattazione del numero (toLocaleString). */
export function euroCompact(x, locale = "it") {
  if (x == null || (typeof x === "number" && !isFinite(x))) return "\u2014";
  const abs = Math.abs(x);
  if (locale === "en") {
    if (abs >= 1e9) return "\u20AC" + numFix(x / 1e9, 1, locale) + "bn";
    if (abs >= 1e6) return "\u20AC" + numFix(x / 1e6, 1, locale) + "m";
    return euro(x, locale);
  }
  if (abs >= 1e9) return "\u20AC " + numFix(x / 1e9, 1) + " Mld";
  if (abs >= 1e6) return "\u20AC " + numFix(x / 1e6, 1) + " Mln";
  return "\u20AC " + num(x);
}
