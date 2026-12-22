---
title: Indice di Gini regionale
description: Disuguaglianza del reddito netto per regione — indice di Gini ISTAT, 2003-2024
source: ISTAT — Dataflow 32_221
source_url: https://esploradati.istat.it/
period: "2003–2024"
last_modified: 2026-05-27
dataset_slug: istat_gini_regionale
# Il Trentino-Alto Adige è pubblicato solo come due province autonome: un
# indice di Gini regionale non si può ricavare dalle due province.
mappe_escluse: [Trentino-Alto Adige/Südtirol]
data_driven: true
---

# Indice di Gini regionale

```js
import { normalizzaReg, loadItalianRegions, buildMapLookup } from "../import/geo-utils.js";
import { num, numFix, pct, tableFormat } from "../import/format-utils.js";
```

```js
const regTopo = await FileAttachment("../data/regioni.topojson").json();
const { regioniGeo, confiniReg } = await loadItalianRegions(regTopo);
```

```js
const data = await FileAttachment("../data/istat-gini-regionale.json").json();
```

```js
// Filtro: default con fitti imputati (più completo per benessere economico)
const conFitti = view(Inputs.toggle({label: "Includi fitti imputati", value: true}));
const presAffImp = conFitti ? 1 : 2;
const filtered = data.filter(d => d.pres_aff_imp === presAffImp);
```

```js
const anni = [...new Set(filtered.map(d => d.anno))].sort((a, b) => b - a);
const annoSel = view(Inputs.select(new Map(anni.map(a => [String(a), a])), {label: "Anno", value: anni[0]}));
```

```js
const annoData = filtered
  .filter(d => d.anno === annoSel)
  .sort((a, b) => b.gini - a.gini);

// Dati per la mappa e per le statistiche regionali: fuori le province
// autonome (il Trentino non è aggregabile) e gli aggregati ISTAT ("Sud"),
// che altrimenti entrano nella media come se fossero una regione.
const isAggregato = (r) => /Provincia Autonoma|aggregato/i.test(r.regione);
const annoDataRegioni = annoData.filter(d => !isAggregato(d));
const mediaRegionale = d3.mean(annoDataRegioni, d => d.gini);
const minGini = d3.min(annoDataRegioni, d => d.gini);
const maxGini = d3.max(annoDataRegioni, d => d.gini);

// Lookup per mappa con normalizzazione automatica
const giniLookup = buildMapLookup(annoDataRegioni, regioniGeo, "regione", "gini");
```

```js
const trendNazionale = Array.from(
  d3.rollup(filtered.filter(d => !isAggregato(d)), v => d3.mean(v, d => d.gini), d => d.anno),
  ([anno, gini]) => ({anno, gini})
).sort((a, b) => a.anno - b.anno);
```

**Nel ${String(annoSel)} la media regionale dell'indice di Gini è ${numFix(mediaRegionale, 3)} (${conFitti ? "con" : "senza"} fitti imputati). La regione con il Gini più alto è ${annoDataRegioni[0].regione} (${numFix(annoDataRegioni[0].gini, 3)}), quella più bassa è ${annoDataRegioni[annoDataRegioni.length - 1].regione} (${numFix(annoDataRegioni[annoDataRegioni.length - 1].gini, 3)}).**

Disuguaglianza del reddito netto per regione, misurata con l'indice di Gini. I dati permettono di confrontare il livello di disuguaglianza tra territori e la sua evoluzione nel tempo. Ogni numero di questa pagina è calcolato dai dati pubblicati.

**Fonte**: [ISTAT](https://esploradati.istat.it/) · **Periodo**: 2003–2024

<div class="grid grid-cols-3">
  <div class="card">
    <h3>Media regionale</h3>
    <span class="big">${numFix(mediaRegionale, 3)}</span>
    <small style="opacity:0.6">${annoSel} ${conFitti ? "con" : "senza"} fitti imputati</small>
  </div>
  <div class="card">
    <h3>Regioni</h3>
    <span class="big">${annoDataRegioni.length}</span>
  </div>
  <div class="card">
    <h3>Min – Max</h3>
    <span class="big">${numFix(minGini, 3)} – ${numFix(maxGini, 3)}</span>
  </div>
</div>

---

## 1. Disuguaglianza per regione — ${String(annoSel)}

La mappa mostra la distribuzione geografica della disuguaglianza, con le regioni del Sud che presentano i valori più alti. L'indice di Gini varia da 0 (uguaglianza perfetta) a 1 (massima disuguaglianza).

```js
Plot.plot({
  title: `Indice di Gini per regione — ${String(annoSel)}`,
  projection: {type: "mercator", domain: regioniGeo},
  width: 800,
  height: 600,
  color: {scheme: "YlOrRd", legend: true, label: "Gini", type: "quantile"},
  marks: [
    Plot.geo(regioniGeo, {
      fill: d => giniLookup.get(normalizzaReg(d.properties.DEN_REG)),
      stroke: "#888",
      strokeWidth: 0.25,
      tip: true
    }),
    Plot.geo(confiniReg, {
      stroke: "#888",
      strokeWidth: 0.7
    })
  ]
})
```

> **Nota di lettura**: la legenda usa la scala `quantile` — ogni colore contiene lo stesso numero di regioni. Il Trentino-Alto Adige non è in mappa: ISTAT pubblica l'indice solo per le due province autonome e un Gini regionale non si ricava dalla loro media. Le statistiche regionali escludono anche l'aggregato "Sud". I valori precisi sono nella tabella in fondo.

---

## 2. Evoluzione regionale ${trendNazionale[0].anno}–${trendNazionale[trendNazionale.length - 1].anno}

La media regionale dell'indice di Gini mostra una leggera riduzione della disuguaglianza nei primi anni, seguita da una risalita graduale.

```js
Plot.plot({
  title: `Andamento media regionale ${conFitti ? "con" : "senza"} fitti imputati`,
  width: 800,
  height: 350,
  x: {tickFormat: d => String(d), label: null},
  y: {grid: true, label: "Gini (0-1)"},
  marks: [
    Plot.lineY(trendNazionale, {
      x: "anno",
      y: "gini",
      tip: {format: {y: d => d.toFixed(3)}}
    }),
    Plot.dot(trendNazionale, {
      x: "anno",
      y: "gini",
      fill: "steelblue",
      r: 2
    }),
    Plot.areaY(trendNazionale, {
      x: "anno",
      y: "gini",
      fill: "steelblue",
      fillOpacity: 0.05
    })
  ]
})
```

---

## Dettaglio per regione

```js
const annoConDelta = annoDataRegioni.map((d, i) => ({
  ...d,
  pos: i + 1,
  diff_media: d.gini - mediaRegionale
}));
```

```js
const { header, format } = tableFormat({
  pos: { label: "#", fmt: "num" },
  regione: { label: "Regione", fmt: "string" },
  gini: { label: "Gini", fmt: "num", decimals: 3 },
  diff_media: { label: "Δ media", fmt: "num", decimals: 3 },
});
```

```js
Inputs.table(annoConDelta, {
  columns: ["pos", "regione", "gini", "diff_media"],
  header,
  format,
  rows: 25,
  width: "100%"
})
```

---

## Limiti

- **Copertura**: la serie copre il periodo 2003-2024. Dati 2025 non ancora disponibili al momento dell'ultimo aggiornamento.
- **Fitti imputati**: il toggle "Includi fitti imputati" controlla se nel reddito è incluso il valore figurativo della proprietà dell'abitazione. Con i fitti imputati la disuguaglianza è sistematicamente più bassa (~0.03 punti).
- **Indice di Gini**: misura la disuguaglianza della distribuzione del reddito netto. Non cattura disuguaglianza di ricchezza, consumi o opportunità.

---

## Risorse

- [ISTAT — Esplora dati](https://esploradati.istat.it/)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/istat-gini-regionale)
