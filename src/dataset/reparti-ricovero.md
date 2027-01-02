---
title: Posti letto per disciplina ospedaliera
description: Reparti di ricovero italiani per disciplina — posti letto ordinari, day hospital, day surgery, tasso di utilizzo e degenza media, 2022
source: Ministero della Salute
source_url: https://www.salute.gov.it/portale/lea/dettaglioContenutiLea.jsp?lingua=italiano&id=5551&area=Lea&menu=vuoto
period: "2022"
last_modified: 2026-06-05
dataset_slug: reparti_ricovero
data_driven: true
---

# Posti letto per disciplina ospedaliera

La capacità ricettiva degli ospedali italiani per disciplina: Medicina Generale, Chirurgia, Ortopedia, Ostetricia, Terapia Intensiva e tutte le altre specialità. Per ogni disciplina i posti letto disponibili, il tasso di utilizzo e la degenza media. Dati 2022 del Ministero della Salute.

**Fonte**: Ministero della Salute · **Periodo**: 2022

```js
import { num, euro, euroCompact, pct, numFix, tableFormat } from "../import/format-utils.js";
```

```js
const data = await FileAttachment("../data/reparti-ricovero.json").json();
```

```js
// NOTA: tasso_utilizzo nel dataset originale è pre-calcolato con formula diversa
// dalla semplice occupazione letti. Per la visualizzazione calcoliamo il tasso
// di occupazione standard: (letti_utilizzati / letti_disponibili) × 100
const dataArricchiti = data.map(d => ({
  ...d,
  tasso_occupazione: d.posti_letto_degenza_ordinaria > 0
    ? (d.posti_letto_utilizzati / d.posti_letto_degenza_ordinaria) * 100
    : null
}));

// Aggregazione per disciplina
const perDisciplina = Array.from(d3.rollup(dataArricchiti, v => ({
  letti_ordinari: d3.sum(v, d => d.posti_letto_degenza_ordinaria),
  letti_dh: d3.sum(v, d => d.posti_letto_day_hospital),
  letti_ds: d3.sum(v, d => d.posti_letto_day_surgery),
  letti_util: d3.sum(v, d => d.posti_letto_utilizzati),
  tasso_medio: (() => {
    const totUtil = d3.sum(v, d => d.posti_letto_utilizzati);
    const totOrd = d3.sum(v, d => d.posti_letto_degenza_ordinaria);
    return totOrd > 0 ? (totUtil / totOrd) * 100 : null;
  })(),
  // media pesata per i dimessi
  degenza_media: d3.sum(v, d => d.dimessi) > 0
    ? d3.sum(v, d => d.degenza_media_ordinaria * d.dimessi) / d3.sum(v, d => d.dimessi)
    : null,
}), d => d.disciplina), ([disciplina, v]) => ({disciplina, ...v}))
  .sort((a,b) => b.letti_ordinari - a.letti_ordinari);

const topDiscipline = perDisciplina.slice(0, 15);

const totaleLettiOrd = d3.sum(dataArricchiti, d => d.posti_letto_degenza_ordinaria);
const totaleLettiDH = d3.sum(dataArricchiti, d => d.posti_letto_day_hospital);
const totaleLettiDS = d3.sum(dataArricchiti, d => d.posti_letto_day_surgery);
const totaleLettiUtil = d3.sum(dataArricchiti, d => d.posti_letto_utilizzati);

// Rapporto tra i totali, non media dei tassi di disciplina
const occupazioneMedia = totaleLettiOrd > 0 ? totaleLettiUtil / totaleLettiOrd * 100 : null;
```

**Le discipline con più letti ordinari sono Medicina Generale (${num(topDiscipline[0]?.letti_ordinari)} letti), Chirurgia e Ortopedia. Il tasso di occupazione medio è del ${pct(occupazioneMedia)}.**

<div class="grid grid-cols-4">
  <div class="card">
    <h3>Letti degenza ordinaria</h3>
    <span class="big">${num(totaleLettiOrd)}</span>
  </div>
  <div class="card">
    <h3>Letti Day Hospital</h3>
    <span class="big">${num(totaleLettiDH)}</span>
  </div>
  <div class="card">
    <h3>Letti Day Surgery</h3>
    <span class="big">${num(totaleLettiDS)}</span>
  </div>
  <div class="card">
    <h3>Letti utilizzati</h3>
    <span class="big">${num(totaleLettiUtil)} <small style="opacity:0.6">/ ${num(totaleLettiOrd + totaleLettiDH + totaleLettiDS)}</small></span>
  </div>
</div>

---

## Posti letto ordinari per disciplina

Medicina Generale domina con oltre 31.000 letti, seguita da Chirurgia Generale, Ortopedia e Ostetricia. La distribuzione riflette il peso epidemiologico e organizzativo delle diverse specialità.

```js
Plot.plot({
  title: "Posti letto degenza ordinaria per disciplina — 2022",
  width: 800,
  height: 400,
  marginLeft: 200,
  y: {label: null, tickSize: 0},
  x: {grid: true, tickFormat: "~s"},
  color: {scheme: "Set2"},
  marks: [
    Plot.barX(topDiscipline, {
      y: "disciplina",
      x: "letti_ordinari",
      fill: "disciplina",
      sort: {y: "-x"},
      tip: {format: {x: d => num(d) + " (" + numFix(d / totaleLettiOrd * 100, 1) + "%)"}}
    }),
    Plot.text(topDiscipline, {
      y: "disciplina",
      x: "letti_ordinari",
      text: d => num(d.letti_ordinari),
      dx: 6,
      textAnchor: "start",
      fill: "var(--theme-foreground-muted)",
      fontSize: 11
    }),
    Plot.ruleX([0])
  ]
})
```

---

## Tasso di utilizzo per disciplina

Il tasso di occupazione dei posti letto misura l'efficienza con cui vengono utilizzati i letti disponibili. Un tasso molto alto (sopra il 90%) può indicare saturazione, uno molto basso (sotto il 60%) possibile sovradimensionamento.

```js
const perDisciplinaUtil = perDisciplina
  .filter(d => d.letti_ordinari > 500)  // solo discipline con almeno 500 letti
  .sort((a,b) => b.tasso_medio - a.tasso_medio);
```

```js
Plot.plot({
  title: "Tasso di utilizzo posti letto per disciplina — 2022",
  width: 800,
  height: 400,
  marginLeft: 200,
  y: {label: null, tickSize: 0},
  x: {grid: true, label: "Tasso di occupazione (%)", domain: [0, 100]},
  color: {scheme: "RdYlGn", domain: [50, 90], legend: true},
  marks: [
    Plot.barX(perDisciplinaUtil, {
      y: "disciplina",
      x: "tasso_medio",
      fill: "tasso_medio",
      sort: {y: "-x"},
      tip: {format: {x: d => numFix(d) + "%"}}
    }),
    Plot.ruleX([50, 70, 85])
  ]
})
```

> **Nota**: il tasso di utilizzo è calcolato come (posti letto utilizzati / posti letto di degenza ordinaria) × 100. Valori superiori a 85% indicano saturazione. Sono incluse solo discipline con almeno 500 letti ordinari.

---

## Degenza media per disciplina

La degenza media varia molto per specialità: pochi giorni per Ostetricia e Otorinolaringoiatria, settimane per Recupero e Riabilitazione e Lungodegenti.

```js
const pd = d3.sort(
  perDisciplina.filter(d => d.letti_ordinari > 500),
  d => -d.degenza_media
);
display(Plot.plot({
  title: "Degenza media ordinaria per disciplina (giorni) — 2022",
  width: 800,
  height: 400,
  marginLeft: 200,
  y: {label: null, tickSize: 0},
  x: {grid: true, label: "Degenza media (giorni)"},
  color: {scheme: "BuPu"},
  marks: [
    Plot.barX(pd, {
      y: "disciplina",
      x: "degenza_media",
      fill: "degenza_media",
      sort: {y: "-x"},
      tip: {format: {x: d => numFix(d, 1) + " giorni"}}
    }),
    Plot.text(pd, {
      y: "disciplina",
      x: "degenza_media",
      text: d => numFix(d.degenza_media, 1),
      dx: 6,
      textAnchor: "start",
      fill: "var(--theme-foreground-muted)",
      fontSize: 11
    }),
    Plot.ruleX([0])
  ]
}))
```

---

## Confronto regionale

La distribuzione dei posti letto per disciplina varia significativamente tra regioni. La griglia sotto confronta le prime 4 regioni per numero di letti nelle principali discipline.

```js
const topDisciplineNazionali = perDisciplina.slice(0, 8).map(d => d.disciplina);
const regioniTop = Array.from(d3.rollup(
  dataArricchiti,
  v => d3.sum(v, d => d.posti_letto_degenza_ordinaria),
  d => d.regione
))
  .sort(([, a], [, b]) => d3.descending(a, b))
  .slice(0, 4)
  .map(([r]) => r);

const dataSmallMultiple = dataArricchiti.filter(d =>
  regioniTop.includes(d.regione) && topDisciplineNazionali.includes(d.disciplina)
);
```

```js
Plot.plot({
  title: "Posti letto ordinari — top 8 discipline per regione",
  subtitle: "Prime 4 regioni per numero di letti",
  width: 900,
  height: 300,
  marginLeft: 130,
  fx: {label: null, tickRotate: 0},
  y: {domain: topDisciplineNazionali.slice().reverse(), label: null},
  marks: [
    Plot.barX(dataSmallMultiple, {
      y: "disciplina",
      x: "posti_letto_degenza_ordinaria",
      fx: "regione",
      fill: "steelblue",
      title: d => `${d.disciplina}: ${num(d.posti_letto_degenza_ordinaria)} letti`
    }),
    Plot.ruleX([0])
  ]
})
```

```js
const regioniList = Array.from(new Set(dataArricchiti.map(d => d.regione))).sort(d3.ascending);
const regioneScelta = view(Inputs.select(["Tutte le regioni", ...regioniList], {label: "Filtra per regione", value: "Tutte le regioni"}));
```

```js
if (regioneScelta !== "Tutte le regioni") {
  const regData = data
    .filter(d => d.regione === regioneScelta && topDisciplineNazionali.includes(d.disciplina))
    .map(d => ({...d, posti_letto_degenza_ordinaria: d.posti_letto_degenza_ordinaria}))
    .sort((a, b) => d3.descending(a.posti_letto_degenza_ordinaria, b.posti_letto_degenza_ordinaria));

  display(Plot.plot({
    title: `${regioneScelta} — posti letto ordinari per disciplina`,
    width: 800,
    height: 300,
    marginLeft: 200,
    y: {label: null, tickSize: 0},
    x: {grid: true, tickFormat: "~s"},
    marks: [
      Plot.barX(regData, {
        y: "disciplina",
        x: "posti_letto_degenza_ordinaria",
        fill: "steelblue",
        sort: {y: "-x"},
        title: d => `${num(d.posti_letto_degenza_ordinaria)} letti`
      }),
      Plot.ruleX([0])
    ]
  }))
}
```

---

## Dettaglio per regione e disciplina

```js
const { header, format } = tableFormat({
  regione: { label: "Regione", fmt: "string" },
  disciplina: { label: "Disciplina", fmt: "string" },
  posti_letto_degenza_ordinaria: { label: "Letti ordinari", fmt: "num" },
  posti_letto_utilizzati: { label: "Letti utilizzati", fmt: "num" },
  tasso_occupazione: { label: "Tasso occupaz. %", fmt: "pct" },
  degenza_media_ordinaria: { label: "Degenza media (gg)", fmt: "num", decimals: 1 },
});
```

```js
Inputs.table(dataArricchiti, {
  columns: ["regione", "disciplina", "posti_letto_degenza_ordinaria", "posti_letto_day_hospital", "posti_letto_utilizzati", "tasso_occupazione", "degenza_media_ordinaria"],
  header,
  format,
  rows: 20,
  width: "100%"
})
```

---

## Limiti

- **Copertura**: i dati si riferiscono al 2022. Variazioni annuali nella disponibilità di posti letto non sono catturate in questo dataset (vedi posti-letto-stabilimento per la serie storica).
- **Tasso di utilizzo**: il valore è calcolato a livello di reparto. Il tasso aggregato per disciplina può nascondere variazioni significative tra strutture della stessa disciplina.
- **Day Surgery**: i letti di Day Surgery sono dedicati a interventi con ricovero inferiore a 12 ore. Possono essere conteggiati anche in reparti con degenza ordinaria.

---

## Risorse

- [Ministero della Salute — Open Data Reparti di ricovero](https://www.salute.gov.it/portale/lea/dettaglioContenutiLea.jsp?lingua=italiano&id=5551&area=Lea&menu=vuoto)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/reparti-ricovero)
