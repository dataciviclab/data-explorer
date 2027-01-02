---
title: Elezioni Referendum
description: "Referendum italiani dal 1995: affluenza, esiti SI/NO e differenze regionali"
source: open-politica / Ministero dell'Interno
source_url: https://dait.interno.gov.it/
last_modified: 2026-08-21
dataset_slug: elezioni_referendum
data_driven: true
---

```js
const data = await FileAttachment("../data/elezioni-referendum.json").json();
const plot = await import("npm:@observablehq/plot");
import { num, numFix, pct, tableFormat } from "../import/format-utils.js";
```

```js
// Primo quesito di ogni referendum per il trend
// (una consultazione è una data: nel 2016 sono due)
const primoQuesito = data.trend
  .filter(d => d.quesito === 1)
  .map(d => ({...d, data: d.data ?? String(d.anno)})) // snapshot precedente: solo l'anno
  .map(d => ({...d, giorno: new Date(d.data)}));
const dataIt = iso => iso.split("-").reverse().join("/");
const last = primoQuesito[primoQuesito.length - 1];
const first = primoQuesito[0];
const affluenzaMin = d3.least(primoQuesito, d => d.affluenza);
const affluenzaMax = d3.greatest(primoQuesito, d => d.affluenza);
const sottoMeta = primoQuesito.filter(d => d.affluenza < 50).length;
```

# Referendum — Sì o No? L'Italia decide

**${data.kpi.tot_referendum} quesiti referendari dal ${data.kpi.first_year} al ${data.kpi.last_year}. L'affluenza cambia molto da un referendum all'altro: dal ${numFix(affluenzaMin.affluenza, 1)}% del ${dataIt(affluenzaMin.data)} al ${numFix(affluenzaMax.affluenza, 1)}% del ${dataIt(affluenzaMax.data)}.** I referendum sono lo strumento diretto della democrazia italiana: dall'acqua pubblica e dal nucleare (2011) al taglio dei parlamentari (2020).

Risultati dei referendum abrogativi e costituzionali per comune: voti SI/NO, affluenza, schede bianche e nulle. La pagina mostra i quesiti dal ${data.kpi.first_year} al ${data.kpi.last_year}; nel catalogo il dataset parte dal 1974.

---

## 1. Affluenza e esito

<div class="grid grid-cols-3">
  <div class="card"><h3>Quesiti</h3><span class="big">${data.kpi.tot_referendum}</span>
</div>
  <div class="card"><h3>Periodo</h3><span class="big">${data.kpi.first_year}–${data.kpi.last_year}</span>
</div>
  <div class="card"><h3>Affluenza ultima</h3><span class="big">${last ? last.affluenza : "?"}%</span>
</div>
</div>

L'affluenza varia molto e il Sì non prevale sempre. Il grafico mostra l'affluenza e la quota SI per il primo quesito di ogni consultazione.

```js
display(plot.plot({
  title: "Affluenza e quota SI per referendum",
  width: 800, height: 350,
  x: {type: "utc", tickFormat: d => String(d.getUTCFullYear()), label: "Anno"},
  y: {grid: true, label: "%", domain: [0, 100]},
  color: {domain: ["Affluenza", "Quota SI"], range: ["#3182bd", "#2ca02c"], legend: true},
  marks: [
    plot.lineY(primoQuesito, {x: "giorno", y: "affluenza", stroke: "#3182bd", strokeWidth: 2}),
    plot.dot(primoQuesito, {x: "giorno", y: "affluenza", fill: "#3182bd", r: 4}),
    plot.lineY(primoQuesito, {x: "giorno", y: "pct_si", stroke: "#2ca02c", strokeWidth: 2}),
    plot.dot(primoQuesito, {x: "giorno", y: "pct_si", fill: "#2ca02c", r: 4}),
    plot.tip(primoQuesito.filter(d => [1995, 2001, 2006, 2011, 2020, 2022].includes(d.anno)), {x: "giorno", y: "affluenza", title: d => `${dataIt(d.data)}: affluenza ${d.affluenza}%, SI ${d.pct_si}%`}),
    plot.ruleY([50])
  ]
}))
```

> L'affluenza (blu) è sotto il 50% in ${sottoMeta} consultazioni su ${primoQuesito.length}; la quota SI (verde) oscilla. Nei referendum abrogativi, senza quorum il risultato non è valido anche se il Sì prevale.

---

## 2. SI vs NO per regione

Il Nord e il Sud non votano allo stesso modo. Le regioni con più affluenza non sono quelle con più SI.

```js
const regioniPlot = data.per_regione.map(d => ({...d, pct_no: 100 - d.pct_si}));

display(plot.plot({
  title: "Quota SI/NO per regione (ultimo referendum)",
  width: 800, height: 400,
  marginLeft: 140,
  x: {grid: true, label: "% dei voti validi"},
  y: {label: null},
  color: {domain: ["SI", "NO"], range: ["#2ca02c", "#d62728"], legend: true},
  marks: [
    plot.barX(regioniPlot.flatMap(d => [
      {regione: d.regione, pct: d.pct_si, tipo: "SI"},
      {regione: d.regione, pct: d.pct_no, tipo: "NO"}
    ]), {
      y: "regione", x: "pct", fill: "tipo", stack: true, tip: true
    }),
    plot.ruleX([50])
  ]
}))
```

---

## 3. Il primo quesito di ogni consultazione

```js
const { header: tblHeader, format: tblFormat } = tableFormat({
  data: { label: "Data", fmt: "string" },
  quesito: { label: "Quesito", fmt: "num" },
  affluenza: { label: "Affluenza", fmt: "pct" },
  si: { label: "Voti SI", fmt: "num" },
  no: { label: "Voti NO", fmt: "num" },
  pct_si: { label: "% SI", fmt: "pct" }
});
```

```js
Inputs.table(primoQuesito.map(d => ({
  data: d.data,
  affluenza: d.affluenza, si: d.si, no: d.no, pct_si: d.pct_si
})), {
  columns: ["data", "affluenza", "si", "no", "pct_si"],
  header: tblHeader, format: {...tblFormat, data: dataIt},
  rows: 20, width: {data: 82}, sort: "data", reverse: true
})
```

---

## Vedi anche

<div style="display:flex; flex-wrap:wrap; gap:0.5em">
  <a href="/dataset/elezioni-politiche" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Politiche</a>
  <a href="/dataset/elezioni-comunali" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Comunali</a>
  <a href="/dataset/elezioni-europee" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Europee</a>
  <a href="/dataset/elezioni-regionali" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Regionali</a>
</div>

---

## Limiti

- **Fonte**: open-politica / Ministero dell'Interno
- **Periodo**: grafici e indicatori vanno dal ${data.kpi.first_year} al ${data.kpi.last_year}, mentre nel catalogo il dataset parte dal 1974
- **Referendum**: solo abrogativi e costituzionali; non include referendum regionali
- **Quesiti**: ogni referendum può avere più quesiti; il trend usa il primo quesito
- **Schede**: le schede bianche e nulle non sono incluse nel calcolo SI/NO

---

## Risorse

- [open-politica](https://github.com/dataciviclab/open-politica)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/open-politica/tree/main/datasets/elezioni-referendum)
