---
title: Partecipazioni pubbliche
description: Partecipazioni delle PA in società per categoria e settore — MEF, 2020-2023
source: MEF — Dipartimento dell'Economia
source_url: https://www.mef.gov.it/
period: "2020–2023"
last_modified: 2026-06-03
dataset_slug: mef_partecipazioni
data_driven: true
---

# Partecipazioni pubbliche

**Nel ${annoSel} la PA italiana detiene ${num(totPartecipate)} partecipazioni in società, con ${num(totAddetti)} addetti e oneri dichiarati per ${euroCompact(totOneri)}. La domanda che apre i dati: perché in media una partecipazione delle Regioni costa molto più di una dei Comuni?**

Quante società sono controllate dalla PA italiana, quanto costano e quanti addetti impiegano? I dati MEF mostrano le partecipazioni pubbliche per categoria di amministrazione (Comuni, Regioni, Università, ecc.) e settore economico.

**Fonte**: [MEF](https://www.mef.gov.it/) · **Periodo**: 2020–2023

```js
import { num, euroCompact, tableFormat } from "../import/format-utils.js";
```

```js
const partecipazioni = await FileAttachment("../data/mef-partecipazioni.json").json();
// Lo snapshot precedente è un elenco di righe senza totali: la pagina resta leggibile
// finché il job dati non pubblica il nuovo formato.
const data = partecipazioni.righe ?? partecipazioni;
const totali = partecipazioni.totali ?? [];
```

```js
const anni = [...new Set(data.map(d => d.anno))].sort((a, b) => b - a);
const annoSel = view(Inputs.select(new Map(anni.map(a => [String(a), a])), {label: "Anno", value: anni[0]}));
```

```js
const filtered = data.filter(d => d.anno === annoSel);
// Una società partecipata da più categorie compare in più righe: addetti e
// società distinte dell'anno arrivano dal loader, non dalla somma delle righe.
const totale = totali.find(d => d.anno === annoSel) ?? {
  num_partecipate: d3.sum(filtered, d => d.num_partecipate),
  totale_oneri: d3.sum(filtered, d => d.totale_oneri),
};
const totPartecipate = totale.num_partecipate;
const totOneri = totale.totale_oneri;
const totAddetti = totale.totale_addetti ?? null;
const mediaQuota = totale.quota_media ?? null;
```

```js
// Per categoria (aggregato)
const perCategoria = Array.from(
  d3.rollup(filtered, v => ({
    num: d3.sum(v, d => d.num_partecipate),
    oneri: d3.sum(v, d => d.totale_oneri),
    addetti: d3.sum(v, d => d.totale_addetti),
    // media semplice sulle partecipazioni, non media delle medie di settore
    quota_media: d3.sum(v, d => d.num_quote) > 0
      ? d3.sum(v, d => d.quota_media * d.num_quote) / d3.sum(v, d => d.num_quote)
      : null,
  }), d => d.categoria),
  ([categoria, v]) => ({categoria, ...v})
).sort((a, b) => b.num - a.num);
```

```js
// Per categoria + settore (per stacked bar)
const perCatSett = Array.from(
  d3.rollup(filtered, v => ({
    num: d3.sum(v, d => d.num_partecipate),
    oneri: d3.sum(v, d => d.totale_oneri),
    addetti: d3.sum(v, d => d.totale_addetti),
  }), d => d.categoria, d => d.settore),
  ([categoria, settori]) => Array.from(settori, ([settore, v]) => ({categoria, settore, ...v}))
).flat().sort((a, b) => b.num - a.num);
```

```js
// Trend per categoria (evoluzione 2020-2023)
const trendPerCat = Array.from(
  d3.rollup(data, v => d3.sum(v, d => d.num_partecipate), d => d.anno, d => d.categoria),
  ([anno, cats]) => Array.from(cats, ([categoria, num]) => ({anno, categoria, num}))
).flat().sort((a, b) => a.anno - b.anno);

// Top 7 categorie per trend (raggruppa il resto in "Altre")
const topCats = perCategoria.slice(0, 7).map(d => d.categoria);
const trendChart = d3.rollups(
  trendPerCat,
  v => d3.sum(v, d => d.num),
  d => d.anno,
  d => topCats.includes(d.categoria) ? d.categoria : "Altre"
).flatMap(([anno, cats]) => cats.map(([categoria, num]) => ({anno, categoria, num})));
```

<div class="grid grid-cols-4">
  <div class="card">
    <h3>Partecipazioni</h3>
    <span class="big">${num(totPartecipate)}</span>
    ${totale.societa_distinte == null ? "" : html`<small style="opacity:0.6">in ${num(totale.societa_distinte)} società distinte</small>`}
  </div>
  <div class="card">
    <h3>Oneri totali</h3>
    <span class="big">${euroCompact(totOneri)}</span>
  </div>
  <div class="card">
    <h3>Addetti</h3>
    <span class="big">${num(totAddetti)}</span>
  </div>
  <div class="card">
    <h3>Quota media</h3>
    <span class="big">${mediaQuota == null ? "—" : `${Math.round(mediaQuota * 10) / 10}%`}</span>
    <small style="opacity:0.6">partecipazione media</small>
  </div>
</div>

---

## Partecipazioni per categoria e settore

I Comuni detengono la maggior parte delle partecipazioni, divise tra terziario e secondario (municipalizzate, utilities, società strumentali). Le Regioni hanno meno partecipazioni, ma con oneri medi molto più alti (sanità, trasporti). Le Università e le Camere di Commercio completano il quadro con partecipazioni prevalentemente nel terziario.

```js
Plot.plot({
  title: `Partecipazioni per categoria e settore — ${String(annoSel)}`,
  width: 800,
  height: 350,
  marginLeft: 160,
  y: {label: null, tickSize: 0},
  x: {grid: true, tickFormat: "~s"},
  color: {legend: true, scheme: "Set2"},
  marks: [
    Plot.barX(perCatSett, {
      y: "categoria",
      x: "num",
      fill: "settore",
      sort: {y: "-x"},
      tip: true
    }),
    Plot.ruleX([0])
  ]
})
```

---

## Oneri per categoria PA

Nel ${annoSel} l'onere finanziario maggiore è di: ${perOneri[0].categoria} (${euroCompact(perOneri[0].oneri)}). In media una partecipazione costa ${euroCompact(onereMedio("Regioni"))} alle Regioni, soprattutto per sanità e trasporti, e ${euroCompact(onereMedio("Comuni"))} ai Comuni.

```js
const perOneri = [...perCategoria].filter(d => d.oneri > 0).sort((a, b) => b.oneri - a.oneri);
const onereMedio = categoria => {
  const c = perCategoria.find(d => d.categoria === categoria);
  return c && c.num > 0 ? c.oneri / c.num : null;
};
```

```js
Plot.plot({
  title: `Oneri per categoria PA — ${String(annoSel)}`,
  width: 800,
  height: 350,
  marginLeft: 160,
  y: {label: null, tickSize: 0},
  x: {grid: true, tickFormat: "~s"},
  color: {scheme: "Oranges"},
  marks: [
    Plot.barX(perOneri, {
      y: "categoria",
      x: "oneri",
      fill: "oneri",
      sort: {y: "-x"},
      tip: {format: {x: d => euroCompact(d)}}
    }),
    Plot.ruleX([0])
  ]
})
```

---

## Evoluzione 2020-2023

Come cambia il numero di partecipazioni per categoria nel tempo? Le linee mostrano l'evoluzione annuale delle principali categorie. Le partecipazioni di Comuni, Regioni e Università sono in aumento.

```js
Plot.plot({
  title: "Partecipazioni per categoria — trend 2020-2023",
  width: 800,
  height: 350,
  x: {tickFormat: d => String(d), label: null},
  y: {grid: true, tickFormat: "~s", label: "Partecipazioni"},
  color: {legend: true, scheme: "Set2"},
  marks: [
    Plot.line(trendChart, {x: "anno", y: "num", z: "categoria", stroke: "categoria", tip: true}),
    Plot.dot(trendChart, {x: "anno", y: "num", z: "categoria", fill: "categoria", r: 3}),
  ]
})
```

---

## Dettaglio per categoria

```js
const { header, format } = tableFormat({
  categoria: { label: "Categoria PA", fmt: "string" },
  num: { label: "Partecipazioni", fmt: "num" },
  oneri: { label: "Oneri (€)", fmt: "euroCompact" },
  addetti: { label: "Addetti", fmt: "num" },
  quota_media: { label: "Quota media", fmt: "pct" },
});
```

```js
Inputs.table(perCategoria, {
  columns: ["categoria", "num", "oneri", "addetti", "quota_media"],
  header,
  format,
  rows: 20,
  width: "100%"
})
```

---

## La domanda che resta

Il numero di società partecipate racconta solo metà della storia: le Regioni ne detengono poche ma in media molto più costose (sanità e trasporti), i Comuni molte e in media più leggere. Resta aperta la domanda di quanto questo portafoglio partecipato pesi davvero sui bilanci pubblici, e quanto valga la pena di mantenerlo così com'è.

## Limiti

- **Copertura**: la serie copre il periodo 2020-2023. Dati precedenti non sono disponibili.
- **Partecipazioni**: il numero indica le coppie amministrazione e società. Le società distinte sono indicate a parte.
- **Addetti**: ogni società conta una volta per anno, anche se più enti ne detengono quote; per categoria può comparire in più righe. Sono esclusi quattro valori non plausibili dichiarati alla fonte: ACEA ATO 2 (2023), Fondazione ITS Antonio Bruno (2020 e 2021) e GE.SE.SA. (2020). Altri valori cambiano molto da un anno all'altro e restano inclusi, per esempio A2A nel 2023 e HERA nel 2021: la causa può essere il passaggio tra dati della sola società e dati di gruppo.
- **Oneri**: gli oneri impegnati sono quelli dichiarati dalle amministrazioni. La metodologia di rendicontazione può variare tra enti.
- **Quota media**: la quota di partecipazione media è calcolata come media semplice tra le partecipazioni con quota diretta dichiarata, non ponderata per oneri o addetti.
- **Fonte**: i dati provengono dal MEF — Dipartimento dell'Economia, portale Partecipazioni Pubbliche.

---

## Risorse

- [MEF — Partecipazioni Pubbliche](https://www.mef.gov.it/)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/mef-partecipazioni)
