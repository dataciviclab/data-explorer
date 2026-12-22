/**
 * testi-quote.js — frasi calcolate dai dati per i grafici a quote di
 * `/dataset/anac-bandi-gara`, `/dataset/rna-aiuti-stato` e
 * `/dataset/terna-elettricita-per-fonte`.
 *
 * Numeri, anni e periodi vengono dai dati. Un'affermazione che i dati non
 * confermano più non viene scritta.
 */

import { numFix, pct } from "./format-utils.js";
import { gruppiPrincipali, quotaDi, quoteAnnuali } from "./quote-annuali.js";

const ARTICOLATE = {
  il: ["il ", "l'", "lo "],
  al: ["al ", "all'", "allo "],
  dal: ["dal ", "dall'", "dallo "],
  del: ["del ", "dell'", "dello "],
};

/** Preposizione o articolo davanti a una percentuale: «dal 17,1%», «all'82,0%», «allo 0,1%». */
export function conPct(prep, valore, dec = 1) {
  const testo = pct(valore, dec);
  const intero = testo.replace(/[.,].*$|%$/g, "");
  const forma = intero === "0" ? 2 : /^(1|11|8\d?)$/.test(intero) ? 1 : 0;
  return ARTICOLATE[prep][forma] + testo;
}

const unisci = (...frasi) => frasi.filter(Boolean).join(" ");
const minimo = (voci) => voci.reduce((a, b) => (b.v < a.v ? b : a));
const massimo = (voci) => voci.reduce((a, b) => (b.v > a.v ? b : a));
const mld = (v) => numFix(v / 1e9, 1);

// ── ANAC ────────────────────────────────────────────────────────────────────

export const ALTRE = "Altre procedure";
const N_PROCEDURE = 7;
/** Dal 2024 la digitalizzazione porta nei dati anche i contratti di piccolo importo. */
const ANNO_DIGITALIZZAZIONE = 2024;
const DIRETTO = "Affidamento diretto";
const APERTA = "Procedura aperta";

const ETICHETTE_ANAC = {
  "AFFIDAMENTO DIRETTO": DIRETTO,
  "AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE": "Affidamento diretto in adesione ad accordo quadro/convenzione",
  "PROCEDURA APERTA": APERTA,
  "PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE": "Negoziata senza previa pubblicazione",
  "PROCEDURA NEGOZIATA PER AFFIDAMENTI SOTTO SOGLIA": "Negoziata sotto soglia",
  "PROCEDURA RISTRETTA": "Procedura ristretta",
  "AFFIDAMENTO IN ECONOMIA - COTTIMO FIDUCIARIO": "In economia (cottimo fiduciario)",
};

const etichettaAnac = (tipo) => {
  const t = String(tipo);
  return ETICHETTE_ANAC[t] ?? t.charAt(0) + t.slice(1).toLowerCase();
};

/** Lotti per anno: le procedure più frequenti dell'intero periodo e «Altre procedure». */
export function quoteAnac(perTipo) {
  const principali = gruppiPrincipali(perTipo, { gruppo: "tipo", valore: "n_lotti", n: N_PROCEDURE });
  const righe = perTipo.map((r) => ({
    anno: r.anno,
    procedura: principali.includes(r.tipo) ? etichettaAnac(r.tipo) : ALTRE,
    lotti: r.n_lotti,
  }));
  return quoteAnnuali(righe, { gruppo: "procedura", valore: "lotti", gruppi: [...principali.map(etichettaAnac), ALTRE] });
}

export function testoAnacIntro(quote) {
  const last = quote.anni.at(-1);
  const lotti = (g) => quote.righe.find((r) => r.anno === last && r.gruppo === g)?.valore ?? 0;
  // Confronto anche con «Altre procedure»: se le supera, supera ogni voce che contengono.
  const prima = lotti(DIRETTO) > 0 && quote.gruppi.every((g) => g === DIRETTO || lotti(g) < lotti(DIRETTO));
  return unisci(
    "Come cambia il tipo di procedura nel tempo?",
    prima && `Nel ${last} l'affidamento diretto è la procedura più frequente per numero di lotti.`,
  );
}

export function testoAnacNota(quote) {
  const first = quote.anni[0];
  const last = quote.anni.at(-1);
  const da = (g) => conPct("dal", quotaDi(quote, first, g));
  const a = (g) => conPct("al", quotaDi(quote, last, g));
  const cresce = quotaDi(quote, last, DIRETTO) > quotaDi(quote, first, DIRETTO);
  return unisci(
    "Ogni barra vale 100% e comprende i lotti dell'anno inclusi nella tabella per procedura, con le esclusioni indicate in Limiti.",
    first < last && quote.gruppi.includes(DIRETTO) && quote.gruppi.includes(APERTA)
      && `Dal ${first} al ${last} la quota dell'affidamento diretto passa ${da(DIRETTO)} ${a(DIRETTO)}, quella della procedura aperta ${da(APERTA)} ${a(APERTA)}.`,
    first < ANNO_DIGITALIZZAZIONE && last >= ANNO_DIGITALIZZAZIONE
      && `Le quote dal ${ANNO_DIGITALIZZAZIONE} non sono direttamente confrontabili con le precedenti: con la digitalizzazione i dati comprendono molti più contratti di piccolo importo. Il grafico non permette di distinguere quanto ${cresce ? "dell'aumento" : "della variazione"} dipenda da questo e quanto da un uso diverso delle procedure.`,
    quote.gruppi.includes(ALTRE)
      && "«Altre procedure» comprende tutte le voci diverse dalle sette procedure più frequenti nell'intero periodo analizzato, inclusi i codici non decodificati.",
  );
}

/** Domanda finale: la premessa resta solo se gli affidamenti diretti sono almeno raddoppiati. */
export function testoAnacDomanda(quote) {
  const lotti = (anno) => quote.righe.find((r) => r.anno === anno && r.gruppo === DIRETTO)?.valore ?? 0;
  const prima = lotti(quote.anni[0]);
  return prima > 0 && lotti(quote.anni.at(-1)) >= 2 * prima
    ? "Gli affidamenti diretti sono molto più numerosi che in passato. Quanto dipende dalle nuove regole e quanto dal fatto che oggi vengono registrati più contratti di piccolo importo? E quali effetti ha sulla concorrenza?"
    : "Quali effetti ha l'affidamento diretto sulla concorrenza?";
}

export function testoAnacLimiti(quote, trend) {
  const scarti = trend
    .filter((t) => t.n_lotti > 0 && quote.totali.has(t.anno))
    .map((t) => (Math.abs(t.n_lotti - quote.totali.get(t.anno)) / t.n_lotti) * 100);
  const max = scarti.length ? Math.max(...scarti) : null;
  return unisci(
    "il denominatore è il numero di lotti dell'anno presenti nella tabella per procedura. La tabella applica specifici filtri di qualità e completezza.",
    max != null && `Nel periodo analizzato, la differenza rispetto al totale annuo dei lotti è ${max < 0.1 ? `inferiore ${conPct("al", 0.1)}` : `al massimo ${conPct("del", max)}`}.`,
  );
}

// ── RNA ─────────────────────────────────────────────────────────────────────

const PMI = "PMI";
const COVID = [2020, 2021];
export const ETICHETTE_RNA = {
  PMI,
  "Grande impresa": "Grande impresa",
  "Non classificata": "Non classificata (categoria della fonte)",
};

/** Importi per anno e tipo di beneficiario. «-» e nullo sono tipi mancanti, non categorie. */
export function quoteRna(tipi) {
  const righe = tipi
    .filter((r) => r.tipo != null && r.tipo !== "" && r.tipo !== "-")
    .map((r) => ({ anno: r.anno, tipo: ETICHETTE_RNA[r.tipo] ?? r.tipo, importo: r.importo }));
  return quoteAnnuali(righe, { gruppo: "tipo", valore: "importo", gruppi: Object.values(ETICHETTE_RNA) });
}

export function testoRnaTrend(trend) {
  const voci = trend.map((t) => ({ anno: t.anno, v: t.importo })).sort((a, b) => a.anno - b.anno);
  if (voci.some((t) => !Number.isFinite(t.v))) return "";
  const pre = voci.filter((t) => t.anno < COVID[0]);
  const covid = voci.filter((t) => COVID.includes(t.anno));
  // L'ultimo anno resta nel grafico ma non nella frase: la sua copertura non è nota.
  const post = voci.filter((t) => t.anno > COVID[1]).slice(0, -1);
  const periodo = pre.length ? `${pre[0].anno}-${pre.at(-1).anno}` : "";
  const frasi = [];
  if (pre.length > 1) frasi.push(`Tra il ${pre[0].anno} e il ${pre.at(-1).anno} gli aiuti annui sono compresi tra ${mld(minimo(pre).v)} e ${mld(massimo(pre).v)} miliardi.`);
  if (covid.length === COVID.length) frasi.push(`Nel biennio ${COVID.join("-")} superano in totale i ${numFix(Math.floor((covid[0].v + covid[1].v) / 1e9), 0)} miliardi.`);
  if (pre.length > 1 && post.length > 1 && minimo(post).v > massimo(pre).v) {
    const basso = minimo(post);
    const fine = post.at(-1);
    const inizio = post[0];
    // «Dal» comprende anche l'ultimo anno: se è sotto quei livelli, il periodo si ferma prima.
    const periodoPost = voci.at(-1).v > massimo(pre).v ? `Dal ${inizio.anno}` : `Tra il ${inizio.anno} e il ${fine.anno}`;
    const sopra = `${periodoPost} l'importo resta sopra i livelli del ${periodo}`;
    frasi.push(basso.anno > inizio.anno && fine.anno > basso.anno
      ? `${sopra}, ma senza un andamento regolare: scende a ${mld(basso.v)} miliardi nel ${basso.anno} e risale a ${mld(fine.v)} nel ${fine.anno}.`
      : `${sopra}.`);
  }
  return frasi.join(" ");
}

export function testoRnaQuote(quote) {
  const serie = quote.righe.filter((r) => r.gruppo === PMI).map((r) => ({ anno: r.anno, v: r.quota }));
  if (!serie.length) return "";
  const last = serie.at(-1);
  const picco = massimo(serie);
  const dopo = serie.filter((s) => s.anno > picco.anno && s.anno < last.anno);
  const basso = dopo.length && minimo(dopo).v < picco.v ? minimo(dopo) : null;
  // «Ogni anno» solo se la quota è calcolabile, e sopra la metà, in tutti gli anni dei dati.
  const prevale = !quote.esclusi.length && serie.every((s) => s.v > 50);
  const ultimo = quote.esclusi.every((e) => e.anno < last.anno);
  return unisci(
    prevale
      && "Le PMI (piccole e medie imprese) ricevono ogni anno oltre la metà dell'importo degli aiuti per cui è disponibile l'informazione sul tipo di beneficiario.",
    basso && `La quota delle PMI raggiunge ${conPct("il", picco.v)} nel ${picco.anno} e scende ${conPct("al", basso.v)} nel ${basso.anno}.`
      .replace("La quota delle PMI", prevale ? "La loro quota" : "La quota delle PMI"),
    `Nel ${last.anno}${ultimo ? ", ultimo anno disponibile e forse incompleto," : ""} ${basso ? "è" : "la quota delle PMI è"} pari ${conPct("al", last.v)}.`,
    "Il grafico descrive l'evoluzione delle quote, senza identificarne le cause.",
  );
}

export function testoRnaLimiti(quote, trend) {
  const esclusa = trend
    .filter((t) => t.importo > 0 && quote.totali.has(t.anno))
    .map((t) => ({ anno: t.anno, v: ((t.importo - quote.totali.get(t.anno)) / t.importo) * 100 }));
  const max = esclusa.length ? massimo(esclusa) : null;
  const altri = esclusa.filter((e) => e !== max);
  return unisci(
    "le quote sono calcolate sull'importo degli aiuti (equivalente sovvenzione lordo), non sul loro numero.",
    quote.gruppi.includes(ETICHETTE_RNA["Non classificata"]) && "Il denominatore comprende la categoria «Non classificata», presente nei dati.",
    max?.v >= 0.05 && `Sono esclusi gli aiuti per cui il tipo di beneficiario manca: ${conPct("il", max.v)} dell'importo nel ${max.anno}${altri.length ? ` e al massimo ${conPct("il", Math.max(0, massimo(altri).v))} negli altri anni` : ""}.`,
  );
}

// ── Terna ───────────────────────────────────────────────────────────────────

const FONTI = ["Termoelettrico", "Idrico", "Fotovoltaico", "Eolico", "Geotermoelettrico", "Accumulo Stand Alone"];

/** Produzione netta per anno e fonte: ogni anno presente nei dati, senza esclusioni a mano. */
export const quoteTerna = (righe) => quoteAnnuali(righe, { gruppo: "fonte", valore: "produzione_gwh", gruppi: FONTI });

export function testoTernaMix(quote) {
  const first = quote.anni[0];
  const last = quote.anni.at(-1);
  if (!(first < last)) return "";
  const serie = (g) => quote.righe.filter((r) => r.gruppo === g).map((r) => ({ anno: r.anno, v: r.quota }));
  const termo = serie("Termoelettrico");
  const idrico = serie("Idrico");
  const foto = serie("Fotovoltaico");
  const frasi = [];
  if (termo.length) {
    const cala = termo.at(-1).v < termo[0].v;
    const irregolare = termo.some((t, i) => i && (cala ? t.v > termo[i - 1].v : t.v < termo[i - 1].v));
    let frase = `Tra il ${first} e il ${last} la quota del termoelettrico ${cala ? "scende" : "passa"} ${conPct("dal", termo[0].v)} ${conPct("al", termo.at(-1).v)}`;
    if (cala && irregolare) {
      frase += ", ma non in modo regolare";
      const secco = idrico.length ? minimo(idrico) : null;
      const i = secco ? termo.findIndex((t) => t.anno === secco.anno) : -1;
      if (i > 0 && termo[i].v > termo[i - 1].v) frase += `: nel ${secco.anno} risale ${conPct("al", termo[i].v)}, quando l'idrico tocca il minimo (${pct(secco.v)})`;
    }
    frasi.push(`${frase}.`);
  }
  if (foto.length) frasi.push(`Il fotovoltaico passa ${conPct("dal", foto[0].v)} ${conPct("al", foto.at(-1).v)}.`);
  return frasi.join(" ");
}

/** Verbo secondo il segno della variazione: la frase resta vera se la tendenza si inverte. */
export const verso = (v, su, giu) => (v >= 0 ? su : giu);

/** «è cresciuto del 57%» / «è calato del 3%». */
export const variazione = (v) => (v == null ? "" : `${v >= 0 ? "è cresciuto" : "è calato"} ${conPct("del", Math.abs(v), 0)}`);
