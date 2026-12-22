---
title: PNRR Gare — Italia Domani
description: "Gare d'appalto dei progetti PNRR (fonte ReGiS): collegamento CUP→CIG, importi, procedura e submisura"
source: MEF — Italia Domani (italiadomani.gov.it)
source_url: https://italiadomani.gov.it/
period: "2018–2026"
last_modified: 2026-08-20
dataset_slug: pnrr_gare
data_driven: true
---

```js
const data = await FileAttachment("../data/pnrr-gare.json").json();
const plot = await import("npm:@observablehq/plot");
import { num, numFix, pct } from "../import/format-utils.js";
```

```js
// Calcoli derivati
const last = data.trend[data.trend.length - 1];
const trendCompleto = data.trend.filter(d => d.anno < last.anno);
const lastComplete = trendCompleto.length ? trendCompleto[trendCompleto.length - 1] : last;
const peak = data.trend.reduce((a, b) => b.n_gare > a.n_gare ? b : a);
const dopoPicco = data.trend.find(d => d.anno === peak.anno + 1);
const variazioneDopoPicco = dopoPicco ? Math.round((dopoPicco.n_gare / peak.n_gare - 1) * 100) : null;
const variazioneUltimoCompleto = dopoPicco ? Math.round((lastComplete.n_gare / dopoPicco.n_gare - 1) * 100) : null;
const gap = data.kpi.importo_mld - data.kpi.aggiudicato_mld;
const gareDirette = data.per_procedura.find(d => d.procedura === "AFFIDAMENTO DIRETTO");
const pctDirette = gareDirette ? Math.round(gareDirette.n_gare / data.kpi.n_gare * 100) : null;
const pctDiretteLabel = pctDirette === null ? "n/d" : `${pctDirette}%`;
const procAperta = data.per_procedura.find(d => d.procedura.includes("APERTA"));
const pctProcAperta = procAperta ? (procAperta.n_gare / data.kpi.n_gare * 100).toFixed(1) : "n/d";
```

# PNRR Gare — il clock corre, i soldi partono?

**${num(data.kpi.n_gare)} gare d'appalto per ${numFix(data.kpi.importo_mld, 1)} mld di importo; il ${numFix(data.kpi.importo_mld > 0 ? data.kpi.aggiudicato_mld / data.kpi.importo_mld * 100 : 0, 0)}% dell'importo è aggiudicato.** Dopo il picco del ${peak.anno} (${num(peak.n_gare)} gare), nel ${dopoPicco.anno} le gare sono scese a ${num(dopoPicco.n_gare)} (${variazioneDopoPicco}% rispetto all'anno precedente) e nel ${lastComplete.anno} sono risalite a ${num(lastComplete.n_gare)} (${variazioneUltimoCompleto >= 0 ? "+" : ""}${variazioneUltimoCompleto}%). Il ${last.anno} è parziale (${num(last.n_gare)} gare) e non confrontabile. Quanto resta da aggiudicare?

Il PNRR (Piano Nazionale di Ripresa e Resilienza) finanzia progetti di infrastrutture, transizione verde e digitalizzazione. Ogni progetto ha un CUP; quando parte la gara, viene pubblicato un CIG. Questi dati mostrano quante gare vengono pubblicate, quanto valgono, e quante vengono effettivamente aggiudicate.

---

## 1. L'esplosione delle gare

<div class="grid grid-cols-4">
  <div class="card"><h3>Gare totali</h3><span class="big">${num(data.kpi.n_gare)}</span></div>
  <div class="card"><h3>Progetti (CUP)</h3><span class="big">${num(data.kpi.n_progetti)}</span></div>
  <div class="card"><h3>Importo</h3><span class="big">${numFix(data.kpi.importo_mld, 1)} mld</span></div>
  <div class="card"><h3>Differenza tra somme</h3><span class="big">${numFix(gap, 1)} mld</span></div>
</div>

> **Nota metodologica**: i KPI contano CIG validi distinti; gli importi sono deduplicati per CIG (dove la fonte ha importi discordanti per lo stesso CIG si usa il massimo) e le righe con CIG assente o non valido sono escluse. Le ripartizioni per submisura e per procedura non sono additive tra loro: una gara può comparire su più submisure e la procedura esclude `NON DICHIARATA`. Anche la card “Progetti (CUP)” conta solo i CUP con almeno un CIG valido.

Dal 2022 il PNRR ha prodotto una valanga di gare. Il ${peak.anno} ha registrato il picco con **${num(peak.n_gare)} gare**; sul totale il ${pctDiretteLabel} è affidamento diretto. Ma il numero di gare non equivale ai soldi spesi — molte sono piccole e molte restano sulla carta.

```js
display(plot.plot({
  title: "Gare pubblicate per anno",
  width: 800, height: 300,
  x: {tickFormat: String, label: null},
  y: {grid: true, label: "Numero gare"},
  marks: [
    plot.barY(data.trend, {x: "anno", y: "n_gare", fill: "#3182bd", tip: true}),
    plot.ruleY([0])
  ]
}))
```

---

## 2. Il gap tra gare e aggiudicazioni

Le gare vengono pubblicate, ma quanto vale quello che viene aggiudicato? Il grafico mostra l'importo totale (blu) e quello effettivamente aggiudicato (verde). La differenza tra i due è una differenza tra somme: in alcuni CIG l'aggiudicato supera il complessivo nella fonte, quindi il divario può sottostimare il non aggiudicato.

```js
// Dati per grouped bar
const groupedData = data.trend.flatMap(d => [
  {anno: String(d.anno), valore: d.importo_mld, tipo: "Importo gara"},
  {anno: String(d.anno), valore: d.aggiudicato_mld, tipo: "Aggiudicato"}
]);

display(plot.plot({
  title: "Importo vs Aggiudicato per anno (miliardi €)",
  width: 800, height: 350,
  fx: {label: null},
  x: {label: null},
  y: {grid: true, label: "Miliardi €"},
  color: {domain: ["Importo gara", "Aggiudicato"], range: ["#3182bd", "#2ca02c"], legend: true},
  marks: [
    plot.barY(groupedData, {x: "anno", y: "valore", fill: "tipo", fx: "tipo", tip: true}),
    plot.ruleY([0])
  ]
}))
```

> **Nel ${peak.anno}**: ${num(peak.n_gare)} gare per €${peak.importo_mld} mld, con €${peak.aggiudicato_mld} mld aggiudicati (**${peak.pct_aggiudicazione}%**).
> **Nel ${lastComplete.anno}** (ultimo anno completo): ${num(lastComplete.n_gare)} gare per €${lastComplete.importo_mld} mld, con €${lastComplete.aggiudicato_mld} mld aggiudicati (**${lastComplete.pct_aggiudicazione}%**).

Il rapporto tra importo aggiudicato e importo complessivo è del ${lastComplete.pct_aggiudicazione}% nel ${lastComplete.anno} e del ${peak.pct_aggiudicazione}% nel ${peak.anno}; nel ${last.anno} (parziale) è ${last.pct_aggiudicazione}%, ma è un rapporto tra somme su un anno incompleto e non è confrontabile con gli anni precedenti. Non è una quota di gare aggiudicate.

---

## 3. Dove va il denaro — le submisure

Non tutti i progetti PNRR sono uguali: le submisure assorbono importi molto diversi e la quota aggiudicata varia da una all'altra.

```js
const subTop = data.per_submisura.slice(0, 8);
const subPlot = subTop.map(d => ({
  ...d,
  label: d.submisura.length > 40 ? d.submisura.slice(0, 40) + "…" : d.submisura,
  pct: d.importo_mln > 0 ? Math.round(d.aggiudicato_mln / d.importo_mln * 100) : 0
}));

display(plot.plot({
  title: "Importo vs Aggiudicato per submisura (milioni €)",
  width: 800, height: 340,
  x: {grid: true, label: "Milioni €"},
  y: {label: null},
  marks: [
    plot.barX(subPlot, {y: "label", x: "importo_mln", fill: "#ddd", tip: true, title: d => `${d.submisura}\nImporto: €${d.importo_mln} M`}),
    plot.barX(subPlot, {y: "label", x: "aggiudicato_mln", fill: "#2ca02c", tip: true, title: d => `${d.submisura}\nAggiudicato: €${d.aggiudicato_mln} M (${d.pct}%)`}),
    plot.text(subPlot, {y: "label", x: d => d.importo_mln + 1500, text: d => `${d.pct}%`, fill: "#333", fontSize: 11, textAnchor: "start"}),
    plot.ruleX([0])
  ]
}))
```

```js
// Primi valori per importo, con percentuale calcolata nel blocco
const subPct = d => d.importo_mln > 0 ? Math.round(d.aggiudicato_mln / d.importo_mln * 100) : null;
const subPrima = {...data.per_submisura[0], pct: subPct(data.per_submisura[0])};
const subSeconda = {...data.per_submisura[1], pct: subPct(data.per_submisura[1])};
```

> Le barre grigie sono l'importo totale, le verdi l'importo aggiudicato. La prima submisura per importo, **${subPrima.submisura}**, assorbe ${numFix(subPrima.importo_mln / 1000, 1)} mld e ne aggiudica ${numFix(subPrima.aggiudicato_mln / 1000, 1)} mld (**${subPrima.pct}%**). La seconda, **${subSeconda.submisura}**, ${numFix(subSeconda.importo_mln / 1000, 1)} mld con ${numFix(subSeconda.aggiudicato_mln / 1000, 1)} mld aggiudicati (**${subSeconda.pct}%**). Il divario tra i due importi varia tra le submisure.

---

## 4. Affidamento diretto: semplificazione o frammentazione?

Il **${pctDiretteLabel} delle gare** (${gareDirette ? num(gareDirette.n_gare) : "n/d"} su ${num(data.kpi.n_gare)}) è affidamento diretto; la procedura aperta è il **${pctProcAperta}%**.

```js
const topProc = data.per_procedura.slice(0, 5);
const totalProc = topProc.reduce((s, d) => s + d.n_gare, 0);
```

```js
display(plot.plot({
  title: "Top 5 procedure per numero di gare",
  width: 800, height: 280,
  x: {grid: true, label: "Numero gare"},
  y: {label: null},
  color: {scheme: "Set2"},
  marks: [
    plot.barX(topProc, {
      y: d => d.procedura.length > 45 ? d.procedura.slice(0, 45) + "…" : d.procedura,
      x: "n_gare",
      fill: "procedura",
      tip: true,
      sort: {y: "-x"}
    }),
    plot.text(topProc, {
      y: d => d.procedura.length > 45 ? d.procedura.slice(0, 45) + "…" : d.procedura,
      x: "n_gare",
      text: d => num(d.n_gare),
      dx: 5,
      textAnchor: "start",
      fontSize: 11
    }),
    plot.ruleX([0])
  ]
}))
```

Le prime 5 procedure coprono il ${Math.round(totalProc / data.kpi.n_gare * 100)}% delle gare; l'affidamento diretto da solo ne rappresenta il ${pctDiretteLabel}.

---

## Vedi anche

<div style="display:flex; flex-wrap:wrap; gap:0.5em">
  <a href="/dataset/pnrr-pagamenti" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Pagamenti erogati</a>
  <a href="/dataset/pnrr-progetti" style="text-decoration:none; padding:0.4em 0.8em; border:1px solid #ccc; border-radius:6px; font-size:0.9em">Progetti e stato di avanzamento</a>
</div>

---

## Limiti

- **Fonte**: ReGiS/Italia Domani — dati pubblicati dalle PA aggiudicatrici
- **Copertura**: solo gare con CIG pubblicato e valido; molte gare senza CIG non sono censite
- **Importi**: valori a pubblicazione, deduplicati per CIG; l'importo aggiudicato può essere successivo
- **Differenza tra somme**: il divario tra importo e aggiudicato può sottostimare il non aggiudicato, perché in alcuni CIG l'aggiudicato supera il complessivo nella fonte
- **Tempistica**: i dati del ${last.anno} sono parziali (gare in corso)
- **Non include**: gare sotto soglia comunitaria non pubblicate su ReGiS

---

## Risorse

- [Italia Domani — PNRR](https://italiadomani.gov.it/)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/pnrr-gare)
