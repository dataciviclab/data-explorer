---
title: "Aiuti di Stato — Registro Nazionale Aiuti (RNA)"
description: "Oltre 480 miliardi alle imprese italiane in 10 anni: trend, distribuzione regionale, strumenti e beneficiari degli aiuti pubblici (MIMIT)"
source: MIMIT — Registro Nazionale Aiuti di Stato
source_url: https://www.rna.gov.it/
period: "2017–2026"
data_driven: true
dataset_slug: rna_aiuti_stato
---

# Aiuti di Stato: la mappa del denaro pubblico alle imprese italiane

**Tra il ${first} e il ${last} lo Stato italiano ha concesso ${euroCompact(totale)} in aiuti alle imprese. Il biennio ${covidAnni}, da solo, vale il ${pct(covidShare)} del totale: lo shock COVID ha moltiplicato l'erogazione annuale, passando da ${euroCompact(trendFirst.importo)} (${trendFirst.anno}) a ${euroCompact(trendCovid[1]?.importo ?? 0)} (${trendCovid[1]?.anno}).**

```js
import { euroCompact, pct, numFix, tableFormat } from "../import/format-utils.js";
import { seriesColor } from "../import/palette.js";
import { notaEsclusi } from "../import/quote-annuali.js";
import { ETICHETTE_RNA, quoteRna, testoRnaLimiti, testoRnaQuote, testoRnaTrend } from "../import/testi-quote.js";
```

```js
// Aggregazioni già calcolate dal loader sui mart: la pagina non affetta più
// un cubo da 18 MB, e `importo` è `totale_esl` del mart (somma di elemento_aiuto).
const data = await FileAttachment("../data/rna-aiuti-stato.json").json();
const {
  trend: byAnno,
  regioni: byRegione,
  strumenti: byStrumento,
  tipi: byTipoAnno,
  procedimenti: byProcedimento,
  concedenti: byConcedente,
} = data;

const trendFirst = byAnno[0];
const trendLast = byAnno[byAnno.length - 1];
const first = trendFirst.anno;
const last = trendLast.anno;
const totale = d3.sum(byAnno, d => d.importo);

const trendCovid = byAnno.filter(d => d.anno >= 2020 && d.anno <= 2021);
const covidAnni = `${trendCovid[0]?.anno}–${trendCovid[1]?.anno}`;
const covidImporto = d3.sum(trendCovid, d => d.importo);
const covidShare = totale ? (covidImporto / totale) * 100 : null;

```

<div class="grid grid-cols-2">
  <div class="card"><h3>Aiuti totali ${first}–${last}</h3><span class="big">${euroCompact(totale)}</span></div>
  <div class="card"><h3>Picco COVID</h3><span class="big">${euroCompact(trendCovid[1]?.importo ?? 0)}</span></div>
</div>

## 1. Trend annuale — l'onda COVID e il rientro

```js
const plot = await import("npm:@observablehq/plot");
display(plot.plot({
  title: `Importo aiuti per anno — ${first}–${last}`,
  width: 800, height: 320,
  x: {tickFormat: String},
  y: {grid: true, tickFormat: d => (d / 1e9).toFixed(0) + " B€"},
  marks: [
    plot.barY(byAnno, {x: "anno", y: "importo", fill: d => d.anno >= 2020 && d.anno <= 2021 ? "#d62728" : "#3182bd", tip: true}),
    plot.ruleY([0])
  ]
}))
```

${testoRnaTrend(byAnno)}

## 2. Distribuzione regionale — dove vanno i soldi

```js
const topRegioni = byRegione.slice(0, 10);
display(plot.plot({
  title: `Top 10 regioni per importo aiuti — ${first}–${last}`,
  width: 800, height: 340, marginLeft: 100, marginRight: 50,
  x: {grid: true, tickFormat: d => (d / 1e9).toFixed(0) + " B€"},
  y: {label: null, tickSize: 0},
  marks: [
    plot.barX(topRegioni, {x: "importo", y: "regione", fill: "#3182bd", sort: {y: "-x"}, tip: true}),
    plot.text(topRegioni, {x: "importo", y: "regione", text: d => ` ${euroCompact(d.importo)}`, dx: 6, textAnchor: "start", fontSize: 11}),
    plot.ruleX([0])
  ]
}))
```

La **Lombardia** assorbe ${euroCompact(byRegione[0].importo)}, un quinto del totale nazionale. Le prime 5 regioni totalizzano circa il ${pct(d3.sum(byRegione.slice(0, 5), d => d.importo) / totale * 100)} delle erogazioni.

## 3. Strumenti — garanzie, sovvenzioni e agevolazioni

Gli aiuti non sono tutti uguali. Le **garanzie** (es. SACE) coprono il rischio di prestiti bancari — lo Stato non dà soldi, ma garantisce che se l'impresa non paga, paga lui. Le **sovvenzioni e contributi** sono trasferimenti diretti (crediti d'imposta, fondi a pioggia). Le **agevolazioni fiscali** riducono le tasse. Le garanzie dominano in valore ma il rischio è solo potenziale.

```js
const topStrumenti = byStrumento.slice(0, 5);
display(plot.plot({
  title: "Distribuzione per strumento",
  width: 800, height: 300, marginLeft: 300, marginRight: 50,
  x: {grid: true, tickFormat: d => (d / 1e9).toFixed(0) + " B€"},
  y: {label: null, tickSize: 0},
  marks: [
    plot.barX(topStrumenti, {x: "importo", y: "strumento", fill: "#2ca02c", sort: {y: "-x"}, tip: true}),
    plot.text(topStrumenti, {x: "importo", y: "strumento", text: d => ` ${euroCompact(d.importo)} (${pct(d.importo / totale * 100)})`, dx: 6, textAnchor: "start", fontSize: 11}),
    plot.ruleX([0])
  ]
}))
```

## 4. PMI vs Grande Impresa — come cambia nel tempo

${testoRnaQuote(quoteTipo)} ${notaEsclusi(quoteTipo.esclusi)}

```js
const quoteTipo = quoteRna(byTipoAnno);
const coloriTipo = {
  [ETICHETTE_RNA["Grande impresa"]]: "#2c7fb8",
  [ETICHETTE_RNA.PMI]: "#d62728",
  [ETICHETTE_RNA["Non classificata"]]: "#999"
};
```

```js
display(plot.plot({
  title: "Quota per tipo di beneficiario",
  subtitle: "Quota dell'importo degli aiuti per cui è indicato il tipo di beneficiario (%)",
  width: Math.min(width, 800), height: 320,
  x: {tickFormat: String, label: null},
  y: {grid: true, label: null, tickFormat: d => pct(d * 100, 0)},
  color: {
    legend: true,
    domain: quoteTipo.gruppi,
    // Una categoria nuova della fonte entra in legenda con un colore proprio.
    range: quoteTipo.gruppi.map((g, i) => coloriTipo[g] ?? seriesColor(i + 1))
  },
  marks: [
    plot.barY(quoteTipo.righe, {
      x: "anno", y: "valore", fill: "gruppo", offset: "normalize",
      channels: {Quota: d => pct(d.quota), Importo: d => euroCompact(d.valore)},
      tip: {format: {y: false}}
    }),
  ]
}))
```

## 5. Procedimenti — Notifica, Esenzione, De Minimis

Ogni aiuto deve essere autorizzato dalla Commissione Europea. La **Notifica** è l'autorizzazione preventiva per gli aiuti sopra la soglia europea — richiede valutazione caso per caso. L'**Esenzione** copre categorie standardizzate (es. aiuti regionali sotto certi limiti). Il **De Minimis** sono micro-aiuti sotto la soglia europea che non richiedono notifica — sono piccoli ma capillari (il ${pct(d3.sum(byProcedimento.filter(d => d.procedimento === "De Minimis"), d => d.n) / d3.sum(byProcedimento, d => d.n) * 100)} delle operazioni).

```js
const topProc = byProcedimento.slice(0, 5);
display(plot.plot({
  title: "Distribuzione per procedimento",
  width: 800, height: 260, marginLeft: 130, marginRight: 50,
  x: {grid: true, tickFormat: d => (d / 1e9).toFixed(0) + " B€"},
  y: {label: null, tickSize: 0},
  marks: [
    plot.barX(topProc, {x: "importo", y: "procedimento", fill: "#e67e22", sort: {y: "-x"}, tip: true}),
    plot.text(topProc, {x: "importo", y: "procedimento", text: d => ` ${euroCompact(d.importo)} (${pct(d.importo / totale * 100)})`, dx: 6, textAnchor: "start", fontSize: 11}),
    plot.ruleX([0])
  ]
}))
```

## 6. Top concedenti — chi eroga

Non è lo Stato a dare i soldi direttamente. Gli aiuti passano attraverso **soggetti concedenti** — banche di sviluppo (MedioCredito Centrale, SACE), agenzie (GSE, Invitalia), ministeri. La concentrazione è altissima: pochi grandi erogatori gestiscono la maggior parte dei fondi.

```js
const topConc = byConcedente.slice(0, 10);
display(plot.plot({
  title: "Top 10 soggetti concedenti",
  width: 800, height: 340, marginLeft: 200, marginRight: 50,
  x: {grid: true, tickFormat: d => (d / 1e9).toFixed(0) + " B€"},
  y: {label: null, tickSize: 0},
  marks: [
    plot.barX(topConc, {x: "importo", y: "concedente", fill: "#8e44ad", sort: {y: "-x"}, tip: true}),
    plot.text(topConc, {x: "importo", y: "concedente", text: d => ` ${euroCompact(d.importo)}`, dx: 6, textAnchor: "start", fontSize: 11}),
    plot.ruleX([0])
  ]
}))
```

Solo **${byConcedente[0]?.concedente}** ha erogato ${euroCompact(byConcedente[0]?.importo)}, il ${pct(byConcedente[0]?.importo / totale * 100)} del totale.

---

## Limiti

- **Dati misti**: includono sia aiuti effettivamente erogati che impegni formali.
- **ESL**: gli importi sono in "elemento aiuto" (equivalente sovvenzione lordo), non flussi di cassa.
- **Tipo di beneficiario**: ${testoRnaLimiti(quoteTipo, byAnno)}
- **Aggiornamento**: i dati non indicano fino a quale mese arriva il ${last}. L'ultimo anno può essere incompleto e il confronto con gli anni precedenti richiede cautela.

## Risorse

- [MIMIT — RNA](https://www.rna.gov.it/) — fonte originale
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/rna-aiuti-stato)
