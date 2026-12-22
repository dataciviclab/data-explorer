/**
 * quote-annuali.js — quote per anno e gruppo, a partire dai valori assoluti.
 *
 * Una quota è leggibile solo se il denominatore dell'anno è completo:
 *   - gruppo senza righe in un anno osservato: zero esplicito;
 *   - anno assente nei dati: nessuna riga, nessun valore inventato;
 *   - valore nullo o non numerico, valore negativo o totale zero: l'anno
 *     finisce in `esclusi`, con il motivo, e non viene disegnato.
 */

export const MOTIVO = {
  mancante: "valore mancante",
  negativo: "valore negativo",
  zero: "totale pari a zero",
};

/**
 * Totali e quote per anno.
 *
 * @param {Object[]} righe
 * @param {{anno?: string, gruppo: string, valore: string, gruppi?: string[]}} campi
 *   `gruppi`: ordine dei gruppi; quelli trovati nei dati e non elencati si
 *   aggiungono in coda, così una categoria nuova non esce dal denominatore.
 * @returns {{righe: {anno: number, gruppo: string, valore: number, quota: number}[],
 *   gruppi: string[], anni: number[], totali: Map<number, number>,
 *   esclusi: {anno: number, motivo: string}[]}} `quota` è in percentuale
 */
export function quoteAnnuali(righe, { anno = "anno", gruppo, valore, gruppi = [] }) {
  const trovati = new Set(righe.map((r) => r[gruppo]));
  const ordine = [...gruppi.filter((g) => trovati.has(g)), ...[...trovati].filter((g) => !gruppi.includes(g))];
  const perAnno = new Map();
  for (const r of righe) {
    const a = r[anno];
    if (!perAnno.has(a)) perAnno.set(a, { somme: new Map(), motivo: null });
    const stato = perAnno.get(a);
    const v = r[valore];
    if (typeof v !== "number" || !Number.isFinite(v)) stato.motivo ??= MOTIVO.mancante;
    else {
      if (v < 0) stato.motivo ??= MOTIVO.negativo;
      stato.somme.set(r[gruppo], (stato.somme.get(r[gruppo]) ?? 0) + v);
    }
  }
  const out = { righe: [], gruppi: ordine, anni: [], totali: new Map(), esclusi: [] };
  for (const [a, { somme, motivo }] of [...perAnno].sort(([x], [y]) => x - y)) {
    const totale = [...somme.values()].reduce((s, v) => s + v, 0);
    const escluso = motivo ?? (totale > 0 ? null : MOTIVO.zero);
    if (escluso) {
      out.esclusi.push({ anno: a, motivo: escluso });
      continue;
    }
    out.anni.push(a);
    out.totali.set(a, totale);
    for (const g of ordine) {
      const v = somme.get(g) ?? 0;
      out.righe.push({ anno: a, gruppo: g, valore: v, quota: (v / totale) * 100 });
    }
  }
  return out;
}

/** Quota (%) di un gruppo in un anno; `null` se l'anno non è calcolabile. */
export function quotaDi(quote, anno, gruppo) {
  if (!quote.totali.has(anno)) return null;
  return quote.righe.find((r) => r.anno === anno && r.gruppo === gruppo)?.quota ?? 0;
}

/** Gli `n` gruppi con il valore più alto sull'intero periodo; a parità, ordine alfabetico. */
export function gruppiPrincipali(righe, { gruppo, valore, n }) {
  const totali = new Map();
  for (const r of righe) totali.set(r[gruppo], (totali.get(r[gruppo]) ?? 0) + (Number.isFinite(r[valore]) ? r[valore] : 0));
  return [...totali]
    .sort(([a, x], [b, y]) => y - x || String(a).localeCompare(String(b), "it"))
    .slice(0, n)
    .map(([g]) => g);
}

/** Nota sugli anni non mostrati; stringa vuota se non ce ne sono. */
export function notaEsclusi(esclusi) {
  if (!esclusi.length) return "";
  return `Anni non mostrati perché le quote non sono calcolabili: ${esclusi.map((e) => `${e.anno} (${e.motivo})`).join(", ")}.`;
}
