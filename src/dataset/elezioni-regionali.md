---
title: Elezioni Regionali
description: "Presidenti e liste regionali dal 1970: affluenza e risultati, ultima tornata per ogni regione"
source: open-elezioni / Ministero dell'Interno
source_url: https://dait.interno.gov.it/
period: "1970-2025"
last_modified: 2026-11-29
dataset_slug: elezioni_regionali
data_driven: true
---

```js
const data = await FileAttachment("../data/elezioni-regionali.json").json();
const plot = await import("npm:@observablehq/plot");
import { num, numFix, pct } from "../import/format-utils.js";
```

# Elezioni Regionali — affluenza e liste per regione

**${data.kpi.tot_regioni} regioni su 20 con elezioni dal ${data.kpi.first_year} al ${data.kpi.last_year}. Affluenza nell'ultima tornata: ${data.kpi.aff_media}%** sulle regioni coperte. Le regionali sono il voto che decide chi amministra le regioni — e spesso anticipa le tendenze nazionali.

Risultati delle elezioni regionali per lista: voti e affluenza. La serie parte dal 1970; per ogni regione la scheda mostra l'ultima tornata disponibile. Mancano le quattro regioni a statuto speciale (vedi Limiti).

---

## 1. Affluenza per regione

<div class="grid grid-cols-3">
  <div class="card"><h3>Regioni</h3><span class="big">${data.kpi.tot_regioni}</span></div>
  <div class="card"><h3>Periodo</h3><span class="big">${data.kpi.first_year}–${data.kpi.last_year}</span></div>
  <div class="card"><h3>Affluenza ultima tornata</h3><span class="big">${data.kpi.aff_media}%</span></div>
</div>

```js
display(plot.plot({
  title: "Affluenza per regione (ultima elezione)",
  width: 800, height: 400,
  marginLeft: 140,
  x: {grid: true, label: "% affluenza"},
  y: {label: null},
  marks: [
    plot.barX(data.per_regione, {
      y: "regione", x: "affluenza",
      fill: d => d.affluenza >= 60 ? "#2ca02c" : d.affluenza >= 50 ? "#ff7f0e" : "#d62728",
      tip: true
    }),
    plot.text(data.per_regione, {
      y: "regione", x: "affluenza",
      text: d => `${d.affluenza}%`,
      dx: 5, textAnchor: "start", fontSize: 11
    }),
    plot.ruleX([50])
  ]
}))
```

---

## 2. Le liste che vincono

```js
const ultimeElezioni = [...new Set(data.per_lista.map(d => d.anno))].sort();
const datiPlot = data.per_lista
  .filter(d => ultimeElezioni.includes(d.anno))
  .map(d => ({...d, annoStr: String(d.anno)}));

const rankMap = {};
ultimeElezioni.forEach(a => {
  const items = datiPlot.filter(d => d.anno === a).sort((x, y) => y.voti - x.voti).slice(0, 5);
  items.forEach((d, i) => { rankMap[`${d.anno}_${d.lista}`] = i; });
});
const filtered = datiPlot.filter(d => rankMap[`${d.anno}_${d.lista}`] !== undefined);

display(plot.plot({
  title: "Top 5 liste per elezione regionale (voti)",
  width: 800, height: 350,
  fx: {label: null, padding: 0.2},
  x: {label: "Voti", tickFormat: "~s"},
  y: {label: null},
  marginLeft: 140,
  marks: [
    plot.barX(filtered, {
      y: d => d.lista.length > 18 ? d.lista.slice(0, 18) + "…" : d.lista,
      x: "voti",
      fx: "annoStr",
      fill: "#e6550d",
      tip: true
    }),
    plot.ruleX([0])
  ]
}))
```

---

## Vedi anche

<div style="display:flex; flex-wrap:wrap; gap:0.5em">
  <a href="/dataset/elezioni-politiche" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Politiche</a>
  <a href="/dataset/elezioni-comunali" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Comunali</a>
  <a href="/dataset/elezioni-europee" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Elezioni Europee</a>
  <a href="/dataset/elezioni-referendum" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Referendum</a>
</div>

---

## Limiti

- **Fonte**: open-elezioni / Ministero dell'Interno
- **Copertura**: 16 regioni su 20. Mancano le quattro a statuto speciale — Valle d'Aosta, Trentino-Alto Adige, Friuli-Venezia Giulia e Sardegna — che non sono nella serie open data DAIT usata qui.
- **Tornate parziali**: Sicilia solo 2001, Marche fino al 2015, Molise fino al 2013. Restano fuori le due tornate che il DAIT pubblica solo in XLSX: 2011-10-16 e 2020-09-20 (quest'ultima con Campania, Veneto, Puglia, Liguria, Toscana, Marche).
- **Affluenza**: per ogni regione è l'ultima tornata disponibile, quindi gli anni non coincidono. Il valore aggregato è ponderato sugli elettori delle sole regioni coperte.
- **Liste**: le coalizioni cambiano e le liste locali non sono sempre presenti; le liste con lo stesso nome non sono distinguibili.

---

## Risorse

- [open-elezioni](https://github.com/dataciviclab/open-elezioni)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/open-elezioni/tree/main/datasets/elezioni-regionali)
