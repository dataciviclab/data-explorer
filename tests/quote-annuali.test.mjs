/**
 * Quote al 100% di ANAC, RNA e Terna e blocco condiviso `composition`
 * (FU-ANAC-MIX, casi aggiuntivi dalla review di #401).
 *
 * I casi limite usano dati costruiti: oggi nessuno dei tre dataset contiene
 * nulli, negativi o totali a zero. I controlli sui dati reali girano solo se lo
 * snapshot è installato; uno scarto lì produce un avviso, non un errore.
 */
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { gruppiPrincipali, MOTIVO, notaEsclusi, quotaDi, quoteAnnuali } from "../src/import/quote-annuali.js";
import {
  ALTRE, conPct, ETICHETTE_RNA, quoteAnac, quoteRna, quoteTerna, testoAnacDomanda, testoAnacIntro, testoAnacLimiti, testoAnacNota,
  testoRnaLimiti, testoRnaQuote, testoRnaTrend, testoTernaMix, variazione, verso,
} from "../src/import/testi-quote.js";
import { render } from "./blocks-dom-parity.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pagina = (slug) => readFileSync(join(ROOT, "src/dataset", `${slug}.md`), "utf-8");
const quasi = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ""} ${a} ≠ ${b}`);
const sommaQuote = (q, anno) => q.righe.filter((r) => r.anno === anno).reduce((s, r) => s + r.quota, 0);
const righe = (...v) => v.map(([anno, g, valore]) => ({ anno, g, valore }));
const quote = (...v) => quoteAnnuali(righe(...v), { gruppo: "g", valore: "valore" });

describe("quoteAnnuali: regole di calcolo", () => {
  it("quote proporzionali, somma 100% per anno, totali conservati, anni in ordine", () => {
    const q = quote([2021, "A", 2], [2020, "A", 3], [2020, "B", 1], [2021, "B", 2], [2020, "A", 4]);
    assert.deepEqual(q.anni, [2020, 2021]);
    quasi(quotaDi(q, 2020, "A"), 87.5);
    quasi(quotaDi(q, 2021, "B"), 50);
    for (const a of q.anni) quasi(sommaQuote(q, a), 100);
    assert.deepEqual([...q.totali], [[2020, 8], [2021, 4]]);
  });

  it("gruppo assente in un anno osservato: zero esplicito; anno assente: nessuna riga", () => {
    const q = quote([2020, "A", 3], [2020, "B", 1], [2022, "A", 5]);
    assert.deepEqual(q.anni, [2020, 2022]);
    assert.deepEqual(q.righe.filter((r) => r.anno === 2022).map((r) => [r.gruppo, r.valore, r.quota]), [["A", 5, 100], ["B", 0, 0]]);
    assert.equal(q.righe.some((r) => r.anno === 2021), false);
    assert.deepEqual(q.esclusi, []);
  });

  for (const [nome, valore, motivo] of [
    ["nullo", null, MOTIVO.mancante], ["assente", undefined, MOTIVO.mancante], ["NaN", NaN, MOTIVO.mancante], ["negativo", -1, MOTIVO.negativo],
  ]) {
    it(`valore ${nome}: anno escluso con il motivo, gli altri anni invariati`, () => {
      const q = quote([2020, "A", 3], [2020, "B", 1], [2021, "A", 3], [2021, "B", valore]);
      assert.deepEqual(q.anni, [2020]);
      assert.deepEqual(q.esclusi, [{ anno: 2021, motivo }]);
      assert.equal(quotaDi(q, 2021, "A"), null);
      quasi(sommaQuote(q, 2020), 100);
    });
  }

  it("totale zero: anno escluso, nessuna quota NaN o infinita", () => {
    const q = quote([2020, "A", 0], [2020, "B", 0], [2021, "A", 1]);
    assert.deepEqual(q.esclusi, [{ anno: 2020, motivo: MOTIVO.zero }]);
    assert.ok(q.righe.every((r) => Number.isFinite(r.quota)));
  });

  it("nota sugli anni esclusi: visibile solo se servono", () => {
    assert.equal(notaEsclusi([]), "");
    assert.equal(notaEsclusi([{ anno: 2021, motivo: MOTIVO.negativo }]), "Anni non mostrati perché le quote non sono calcolabili: 2021 (valore negativo).");
  });

  it("una categoria non prevista resta nel denominatore e va in coda", () => {
    const q = quoteAnnuali(righe([2020, "Nuova", 1], [2020, "B", 1], [2020, "A", 2]), { gruppo: "g", valore: "valore", gruppi: ["A", "B", "Mai vista"] });
    assert.deepEqual(q.gruppi, ["A", "B", "Nuova"]);
    quasi(quotaDi(q, 2020, "A"), 50);
  });

  it("gruppi principali: ordine sull'intero periodo, parità in ordine alfabetico", () => {
    const r = righe([2020, "B", 5], [2021, "B", 1], [2020, "A", 6], [2021, "C", 9]);
    assert.deepEqual(gruppiPrincipali(r, { gruppo: "g", valore: "valore", n: 2 }), ["C", "A"]);
  });
});

it("preposizioni davanti alle percentuali", () => {
  const casi = [["dal", 17.1, "dal 17,1%"], ["al", 82, "all'82,0%"], ["dal", 8.3, "dall'8,3%"], ["al", 11, "all'11,0%"], ["al", 0.1, "allo 0,1%"], ["il", 98.6, "il 98,6%"], ["il", 1.2, "l'1,2%"], ["al", 18.4, "al 18,4%"], ["al", 100, "al 100,0%"]];
  for (const [p, v, atteso] of casi) assert.equal(conPct(p, v), atteso);
  assert.equal(variazione(57.2), "è cresciuto del 57%");
  assert.equal(variazione(-8), "è calato dell'8%");
});

// ── ANAC ────────────────────────────────────────────────────────────────────

const TIPI = [
  "AFFIDAMENTO DIRETTO", "PROCEDURA APERTA", "PROCEDURA RISTRETTA", "PROCEDURA NEGOZIATA SENZA PREVIA PUBBLICAZIONE",
  "PROCEDURA NEGOZIATA PER AFFIDAMENTI SOTTO SOGLIA", "AFFIDAMENTO IN ECONOMIA - COTTIMO FIDUCIARIO",
  "AFFIDAMENTO DIRETTO IN ADESIONE AD ACCORDO QUADRO/CONVENZIONE", "SISTEMA DINAMICO DI ACQUISIZIONE", "ND P2_19",
];
const anac = (anni, lotti) => anni.flatMap((anno, i) => TIPI.map((tipo, j) => ({ anno, tipo, n_lotti: lotti(i, j), importo: 1e9 * (j + 1) })));

describe("ANAC: mix procedurale", () => {
  const perTipo = anac([2016, 2024, 2025], (i, j) => (j ? 100 - j * 10 : 100 * (i + 1)));
  const q = quoteAnac(perTipo);

  it("sette procedure più «Altre procedure», le stesse in ogni anno; i codici ND confluiscono in «Altre»", () => {
    assert.equal(q.gruppi.length, 8);
    assert.equal(q.gruppi.at(-1), ALTRE);
    for (const a of q.anni) assert.deepEqual(q.righe.filter((r) => r.anno === a).map((r) => r.gruppo), q.gruppi);
    assert.equal(q.righe.find((r) => r.anno === 2016 && r.gruppo === ALTRE).valore, 30 + 20);
  });

  it("il denominatore è l'anno, non la singola procedura; il raggruppamento conserva i lotti", () => {
    for (const a of q.anni) {
      quasi(sommaQuote(q, a), 100);
      assert.equal(q.totali.get(a), perTipo.filter((r) => r.anno === a).reduce((s, r) => s + r.n_lotti, 0));
    }
    assert.ok(new Set(q.righe.map((r) => r.quota)).size > 3, "le quote non valgono tutte 100");
  });

  it("misura: numero di lotti, non importi", () => {
    const due = quoteAnac([{ anno: 2020, tipo: "AFFIDAMENTO DIRETTO", n_lotti: 9, importo: 1 }, { anno: 2020, tipo: "PROCEDURA APERTA", n_lotti: 1, importo: 99 }]);
    quasi(quotaDi(due, 2020, "Affidamento diretto"), 90);
  });

  it("testi: numeri e anni dai dati; affermazioni non più vere omesse", () => {
    assert.match(testoAnacIntro(q), /Nel 2025 l'affidamento diretto è la procedura più frequente/);
    assert.match(testoAnacNota(q), /^Ogni barra vale 100%.*Dal 2016 al 2025 la quota.*Le quote dal 2024 non sono direttamente confrontabili/);
    const futuro = quoteAnac(anac([2016, 2024, 2025, 2026], (i, j) => (j === 1 ? 999 : 100 - j)));
    assert.equal(testoAnacIntro(futuro), "Come cambia il tipo di procedura nel tempo?");
    assert.match(testoAnacNota(futuro), /Dal 2016 al 2026/);
    const prima = quoteAnac(anac([2016, 2017], (_, j) => 100 - j));
    assert.doesNotMatch(testoAnacNota(prima), /digitalizzazione/);
    assert.doesNotMatch(testoAnacNota(q), /a scapito/);
  });

  it("snapshot futuri: primato, aumento e domanda finale solo se i dati li confermano", () => {
    const conAltre = quoteAnac([...TIPI.map((tipo, j) => ({ anno: 2025, tipo, n_lotti: 100 - j })), { anno: 2025, tipo: "ND P9", n_lotti: 50 }]);
    assert.doesNotMatch(testoAnacIntro(conAltre), /più frequente/, "«Altre procedure» supera l'affidamento diretto");
    assert.match(testoAnacNota(q), /quanto dell'aumento/);
    const cala = quoteAnac(anac([2016, 2027], (i, j) => (j ? 50 : 100 - 60 * i)));
    assert.match(testoAnacNota(cala), /quanto della variazione/);
    assert.match(testoAnacDomanda(q), /^Gli affidamenti diretti sono molto più numerosi/);
    assert.equal(testoAnacDomanda(cala), "Quali effetti ha l'affidamento diretto sulla concorrenza?");
  });

  it("Limiti: scarto calcolato rispetto ai lotti totali", () => {
    const trend = (f) => q.anni.map((anno) => ({ anno, n_lotti: q.totali.get(anno) * f }));
    assert.match(testoAnacLimiti(q, trend(1.0005)), /è inferiore allo 0,1%\.$/);
    assert.match(testoAnacLimiti(q, trend(1.25)), /è al massimo del 20,0%\.$/);
  });
});

// ── RNA ─────────────────────────────────────────────────────────────────────

const rna = (o) => Object.entries(o).flatMap(([anno, [pmi, grande, nc]]) => [
  { anno: +anno, tipo: "PMI", importo: pmi, n: 1 }, { anno: +anno, tipo: "Grande impresa", importo: grande, n: 99 },
  ...(nc === undefined ? [] : [{ anno: +anno, tipo: "Non classificata", importo: nc, n: 1 }]),
]);
const mld = (o) => Object.entries(o).map(([anno, v]) => ({ anno: +anno, importo: v * 1e9 }));

describe("RNA: quote per tipo di beneficiario", () => {
  const tipi = [...rna({ 2019: [80, 20], 2020: [90, 5, 5], 2021: [60, 40, 0], 2022: [70, 30, 0] }), { anno: 2020, tipo: "-", importo: 50 }, { anno: 2020, tipo: null, importo: 50 }];
  const q = quoteRna(tipi);

  it("«Non classificata» è nel denominatore e in legenda; «-» e nullo no", () => {
    assert.deepEqual(q.gruppi, Object.values(ETICHETTE_RNA));
    assert.equal(q.totali.get(2020), 100);
    quasi(quotaDi(q, 2020, "Non classificata (categoria della fonte)"), 5);
    quasi(quotaDi(q, 2019, "Non classificata (categoria della fonte)"), 0, "zero esplicito");
    for (const a of q.anni) quasi(sommaQuote(q, a), 100);
  });

  it("misura: importo, non numero di aiuti", () => quasi(quotaDi(q, 2019, "PMI"), 80));

  it("una categoria nuova entra nel denominatore e in legenda", () => {
    const n = quoteRna([...rna({ 2020: [50, 25] }), { anno: 2020, tipo: "Microimpresa", importo: 25 }]);
    assert.equal(n.gruppi.at(-1), "Microimpresa");
    quasi(quotaDi(n, 2020, "PMI"), 50);
  });

  it("testo delle quote: picco, minimo e ultimo anno dai dati; «oltre la metà» solo se è vero", () => {
    const t = testoRnaQuote(q);
    assert.match(t, /oltre la metà.*La loro quota raggiunge il 90,0% nel 2020 e scende al 60,0% nel 2021\. Nel 2022, ultimo anno disponibile e forse incompleto, è pari al 70,0%\./);
    const sotto = testoRnaQuote(quoteRna(rna({ 2019: [40, 60], 2020: [90, 10], 2021: [60, 40], 2022: [70, 30] })));
    assert.doesNotMatch(sotto, /oltre la metà|La loro/);
    assert.match(sotto, /^La quota delle PMI raggiunge/);
    const sale = testoRnaQuote(quoteRna(rna({ 2019: [60, 40], 2020: [70, 30], 2021: [80, 20] })));
    assert.doesNotMatch(sale, /scende/);
    assert.match(sale, /Nel 2021, ultimo anno disponibile e forse incompleto, la quota delle PMI è pari all'80,0%/);
  });

  it("snapshot futuri: «ogni anno oltre la metà» cade con un solo anno al 50% o non calcolabile", () => {
    const base = { 2024: [73, 27], 2025: [68, 32], 2026: [72, 28] };
    const testo = (o) => testoRnaQuote(quoteRna(rna(o)));
    assert.match(testo(base), /ogni anno oltre la metà/);
    assert.match(testo({ ...base, 2027: [51, 49] }), /ogni anno oltre la metà.*Nel 2027, ultimo anno/);
    for (const pmi of [50, 49, 0]) assert.doesNotMatch(testo({ ...base, 2027: [pmi, 100 - pmi] }), /oltre la metà|La loro/);
    const escluso = testo({ ...base, 2027: [null, 40] });
    assert.doesNotMatch(escluso, /oltre la metà|ultimo anno disponibile/);
    assert.match(escluso, /Nel 2026 .*pari al 72,0%/);
    assert.doesNotMatch(testo({ 2024: [70, 30], 2025: [70, 30], 2026: [70, 30] }), /scende/);
  });

  it("Limiti: quota esclusa calcolata per anno", () => {
    const trend = [{ anno: 2019, importo: 125 }, { anno: 2020, importo: 100 }, { anno: 2021, importo: 101 }, { anno: 2022, importo: 100 }];
    assert.match(testoRnaLimiti(q, trend), /il 20,0% dell'importo nel 2019 e al massimo l'1,0% negli altri anni\.$/);
    assert.doesNotMatch(testoRnaLimiti(q, q.anni.map((anno) => ({ anno, importo: q.totali.get(anno) }))), /Sono esclusi/);
  });

  it("andamento annuale: cambia con i dati e non si pronuncia sull'ultimo anno", () => {
    const base = { 2017: 4.6, 2018: 8.7, 2019: 7.5, 2020: 96, 2021: 107.5, 2022: 78, 2023: 53, 2024: 29.5, 2025: 40.2, 2026: 69 };
    assert.equal(testoRnaTrend(mld(base)), "Tra il 2017 e il 2019 gli aiuti annui sono compresi tra 4,6 e 8,7 miliardi. Nel biennio 2020-2021 superano in totale i 203 miliardi. Dal 2022 l'importo resta sopra i livelli del 2017-2019, ma senza un andamento regolare: scende a 29,5 miliardi nel 2024 e risale a 40,2 nel 2025.");
    assert.doesNotMatch(testoRnaTrend(mld(base)), /2026|69/);
    assert.match(testoRnaTrend(mld({ ...base, 2027: 10 })), /risale a 69,0 nel 2026\.$/);
    assert.doesNotMatch(testoRnaTrend(mld({ ...base, 2024: 8 })), /resta sopra/);
    assert.match(testoRnaTrend(mld({ ...base, 2026: 5 })), /Tra il 2022 e il 2025 l'importo resta sopra/, "ultimo anno sotto i livelli pre-2020");
    assert.equal(testoRnaTrend([...mld(base), { anno: 2027, importo: null }]), "");
  });

  it("la pagina non dichiara completo o parziale l'ultimo anno", () => {
    assert.doesNotMatch(pagina("rna-aiuti-stato"), /sono parziali|anno parziale|estratti a|rientro graduale|sotto i \$/);
  });
});

// ── Terna ───────────────────────────────────────────────────────────────────

const terna = (o) => Object.entries(o).flatMap(([anno, fonti]) => Object.entries(fonti).flatMap(([fonte, v]) => ["Lazio", "Puglia"].map((regione) => ({ anno: +anno, fonte, regione, produzione_gwh: v / 2 }))));
const T0 = { Termoelettrico: 67, Idrico: 20, Fotovoltaico: 8, Eolico: 5 };

describe("Terna: mix per anno", () => {
  const dati = { 2015: T0, 2016: { ...T0, Termoelettrico: 60 }, 2017: { ...T0, Termoelettrico: 66 }, 2018: { ...T0, Idrico: 5, Termoelettrico: 70 }, 2019: { ...T0, Termoelettrico: 40, "Accumulo Stand Alone": 1 } };
  const q = quoteTerna(terna(dati));

  it("ogni anno presente nei dati compare, 2017 compreso; un anno assente resta assente", () => {
    assert.deepEqual(q.anni, [2015, 2016, 2017, 2018, 2019]);
    const senza = { ...dati };
    delete senza[2018];
    assert.deepEqual(quoteTerna(terna({ ...senza, 2020: T0 })).anni, [2015, 2016, 2017, 2019, 2020]);
    assert.doesNotMatch(pagina("terna-elettricita-per-fonte"), /2017|anno !==/);
  });

  it("somma delle fonti, accumulo compreso, pari al totale; una fonte nuova entra da sola", () => {
    assert.equal(q.totali.get(2019), 74);
    for (const a of q.anni) quasi(sommaQuote(q, a), 100);
    const n = quoteTerna(terna({ 2020: { ...T0, Idrogeno: 100 } }));
    assert.equal(n.gruppi.at(-1), "Idrogeno");
    quasi(quotaDi(n, 2020, "Idrogeno"), 50);
  });

  it("un valore regionale nullo esclude l'anno invece di abbassare il denominatore", () => {
    const r = terna({ 2020: T0, 2021: T0 });
    r.at(-1).produzione_gwh = null;
    assert.deepEqual(quoteTerna(r).esclusi, [{ anno: 2021, motivo: MOTIVO.mancante }]);
  });

  it("testo: andamento irregolare e minimo dell'idrico solo se i dati li mostrano", () => {
    assert.match(testoTernaMix(q), /^Tra il 2015 e il 2019 la quota del termoelettrico scende dal 67,0% al 54,1%, ma non in modo regolare: nel 2018 risale al 79,5%, quando l'idrico tocca il minimo \(5,7%\)\. Il fotovoltaico passa dall'8,0% al 10,8%\.$/);
    const regolare = testoTernaMix(quoteTerna(terna({ 2015: T0, 2016: { ...T0, Termoelettrico: 60 }, 2017: { ...T0, Termoelettrico: 50 } })));
    assert.doesNotMatch(regolare, /regolare|risale/);
    assert.match(testoTernaMix(quoteTerna(terna({ 2015: T0, 2016: { ...T0, Termoelettrico: 90 } }))), /termoelettrico passa dal/);
  });

  it("tendenze invertite in uno snapshot futuro: i verbi seguono il segno", () => {
    assert.deepEqual([verso(1, "sale", "scende"), verso(-1, "sale", "scende")], ["sale", "scende"]);
    assert.doesNotMatch(pagina("terna-elettricita-per-fonte"), /è calato in volume|totale è scesa|rinnovabili sale|quasi raddoppiato/);
  });

  it("solo produzione netta: il filtro è nel loader", () => {
    assert.match(readFileSync(join(ROOT, "src/data/produzione-elettrica-fonti.json.py"), "utf-8"), /where="tipo_produzione = 'Netta'"/);
  });
});

// ── Blocco condiviso `composition` ──────────────────────────────────────────

async function barre(data, extra = {}) {
  const blocco = { type: "composition", title: "Prova", x_label: null, y_label: "Quota", by_label: "gruppo", normalize: true, y_format: "num", groups: [...new Set(data.map((d) => d.group))], data, ...extra };
  const doc = new JSDOM((await render(ROOT, {}, [blocco]))["anno:null"]).window.document;
  const svg = [...doc.querySelectorAll("svg")].find((s) => s.querySelector('[aria-label="bar"]'));
  const n = (el, a) => Number(el.getAttribute(a));
  return {
    altezza: n(svg, "height"),
    legenda: [...doc.querySelectorAll('[class*="swatch"]')].filter((s) => s.querySelector(":scope > svg")).map((s) => s.textContent.trim()).filter(Boolean),
    tacche: [...svg.querySelectorAll('[aria-label="y-axis tick label"] text')].map((t) => t.textContent),
    rect: [...svg.querySelectorAll('[aria-label="bar"]:not([aria-hidden]) rect')].map((r) => ({ x: n(r, "x"), y: n(r, "y"), h: n(r, "height") })),
  };
}
const punti = (...v) => v.map(([x, group, y]) => ({ x, group, y }));

describe("blocco composition", () => {
  it("normalize: true: altezze proporzionali, somma costante, barre dentro il grafico", async () => {
    const b = await barre(punti([2020, "A", 3e11], [2020, "B", 1e11], [2021, "A", 2], [2021, "B", 2]));
    quasi(b.rect[0].h / b.rect[1].h, 3);
    quasi(b.rect[2].h / b.rect[3].h, 1);
    quasi(b.rect[0].h + b.rect[1].h, b.rect[2].h + b.rect[3].h);
    for (const r of b.rect) assert.ok(r.y >= 0 && r.y + r.h <= b.altezza, JSON.stringify(r));
    assert.deepEqual([b.tacche[0], b.tacche.at(-1)], ["0%", "100%"]);
  });

  it("normalize: false: valori assoluti, asse nel formato del blocco", async () => {
    const b = await barre(punti([2020, "A", 30], [2020, "B", 10], [2021, "A", 20]), { normalize: false });
    quasi(b.rect[0].h / b.rect[2].h, 1.5);
    quasi(b.rect[0].h / b.rect[1].h, 3);
    for (const r of b.rect) assert.ok(r.y >= 0 && r.y + r.h <= b.altezza);
    assert.ok(b.tacche.includes("40") && b.tacche.every((t) => !t.includes("%")), b.tacche.join(" "));
  });

  it("valori mancanti: nessuna barra, le altre quote restano proporzionali", async () => {
    for (const v of [null, undefined, NaN]) {
      const b = await barre(punti([2020, "A", 3], [2020, "B", v], [2020, "C", 1]));
      assert.equal(b.rect.length, 2);
      quasi(b.rect[0].h / b.rect[1].h, 3);
    }
  });

  it("gruppo assente in un anno: nessuna barra, l'anno resta al 100%; resta in legenda", async () => {
    const b = await barre(punti([2020, "A", 3], [2020, "B", 1], [2021, "A", 5]), { groups: ["A", "B", "C"] });
    assert.equal(b.rect.length, 3);
    quasi(b.rect[2].h, b.rect[0].h + b.rect[1].h);
    assert.deepEqual(b.legenda, ["A", "B", "C"]);
  });

  it("totale zero: barre di altezza zero, nessun NaN", async () => {
    const b = await barre(punti([2020, "A", 3], [2020, "B", 1], [2021, "A", 0], [2021, "B", 0]));
    assert.deepEqual(b.rect.slice(2).map((r) => r.h), [0, 0]);
    assert.ok(b.rect.every((r) => [r.x, r.y, r.h].every(Number.isFinite)));
  });
});

// ── Sorgenti e dati reali ───────────────────────────────────────────────────

describe("sorgenti", () => {
  it("nessun `stack: \"normalize\"`: Plot lo ignora, l'opzione è `offset`", () => {
    const file = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name.startsWith(".") ? [] : e.isDirectory() ? file(join(dir, e.name)) : /\.(md|js)$/.test(e.name) ? [join(dir, e.name)] : []));
    const trovati = file(join(ROOT, "src")).filter((f) => /^(?!\s*(?:\/\/|\*)).*\bstack:\s*["'](?:normalize|expand)["']/m.test(readFileSync(f, "utf-8")));
    assert.deepEqual(trovati, []);
  });

  it("le tre pagine usano le quote calcolate e mostrano gli anni esclusi", () => {
    for (const slug of ["anac-bandi-gara", "rna-aiuti-stato", "terna-elettricita-per-fonte"]) assert.match(pagina(slug), /\$\{notaEsclusi\(/, slug);
    assert.match(pagina("anac-bandi-gara"), /type: "composition"/);
    for (const slug of ["rna-aiuti-stato", "terna-elettricita-per-fonte"]) assert.match(pagina(slug), /offset: "normalize"/, slug);
  });
});

describe("dati reali (solo con lo snapshot installato)", () => {
  const leggi = (n) => JSON.parse(readFileSync(join(ROOT, "src/data", n), "utf-8"));
  const c = (n) => ({ skip: existsSync(join(ROOT, "src/data", n)) ? false : "snapshot non installato" });
  const controlla = (t, q) => {
    for (const a of q.anni) quasi(sommaQuote(q, a), 100, a);
    if (q.esclusi.length) t.diagnostic(`AVVISO: ${notaEsclusi(q.esclusi)}`);
  };
  it("ANAC", c("anac-bandi-gara.json"), (t) => controlla(t, quoteAnac(leggi("anac-bandi-gara.json").per_tipo)));
  it("RNA", c("rna-aiuti-stato.json"), (t) => controlla(t, quoteRna(leggi("rna-aiuti-stato.json").tipi)));
  it("Terna: ogni anno dei dati nel grafico; 2017 e 2024 come pubblicati da Terna", c("produzione-elettrica-fonti.json"), (t) => {
    const dati = leggi("produzione-elettrica-fonti.json");
    const q = quoteTerna(dati);
    controlla(t, q);
    assert.deepEqual([...q.anni, ...q.esclusi.map((e) => e.anno)].sort(), [...new Set(dati.map((d) => d.anno))].sort());
    for (const [anno, gwh] of [[2017, 285265.7], [2024, 263229.3]]) {
      const v = q.totali.get(anno);
      if (v === undefined || Math.abs(v - gwh) > 0.1) t.diagnostic(`AVVISO: totale ${anno} ${v} GWh, pubblicato da Terna ${gwh}`);
    }
  });
});
