---
title: Bandi di gara pubblici ANAC
description: "Bandi CIG 2016-2025 — lotti, importi, procedure e stazioni appaltanti (ANAC)"
source: ANAC - Autorità Nazionale Anticorruzione
source_url: https://dati.anticorruzione.it/
period: "2016–2025"
last_modified: 2026-08-20
dataset_slug: anac_bandi_gara
data_driven: true
---

# Bandi di gara pubblici — cosa ci dice l'ANAC

**In ${last} la PA italiana ha pubblicato ${num(lastTrend.n_lotti)} bandi di gara per un totale di ${numFix(lastTrend.importo_totale / 1e9, 0)} miliardi di euro di importo stimato. Dal ${first} i lotti sono cresciuti del ${numFix(deltaLottiPct, 0)}%, mentre l'importo medio per lotto è calato del ${numFix(-mediaDeltaPct, 0)}%: è semplificazione del Codice Appalti o frammentazione della spesa?**

Bandi di gara registrati dall'ANAC attraverso il sistema CIG (Codice Identificativo Gara), 2016-2025. I dati mostrano quanti bandi vengono pubblicati, a quanto ammontano, come si distribuiscono per procedura e categoria, e dove finisce la spesa. Ogni numero di questa pagina è calcolato dai dati pubblicati: quando i dati vengono ripubblicati, indicatori e grafici si aggiornano di conseguenza.

```js
import { num, numFix, euroCompact, tableFormat } from "../import/format-utils.js";
import { renderBlock } from "../import/blocks.js";
import { notaEsclusi } from "../import/quote-annuali.js";
import { quoteAnac, testoAnacDomanda, testoAnacIntro, testoAnacLimiti, testoAnacNota } from "../import/testi-quote.js";
```

```js
const data = await FileAttachment("../data/anac-bandi-gara.json").json();
const { trend, per_tipo: perTipo, top_sa: topSa } = data;
```

```js
const lastTrend = trend[trend.length - 1];
const firstTrend = trend[0];
const last = lastTrend.anno;
const first = firstTrend.anno;
```

```js
const trendN = trend.map(d => ({ anno: d.anno, lotti: d.n_lotti, importo: d.importo_totale }));
// Lotti assoluti per anno e procedura: le quote le calcola il blocco condiviso.
const mix = quoteAnac(perTipo);
const saLast = topSa.filter(d => d.anno == last).sort((a, b) => b.importo - a.importo).slice(0, 20);
const mediaLotto = lastTrend.n_lotti > 0 ? lastTrend.importo_totale / lastTrend.n_lotti : null;
const mediaFirst = firstTrend.n_lotti > 0 ? firstTrend.importo_totale / firstTrend.n_lotti : null;
const mediaDeltaPct = mediaFirst ? ((mediaLotto - mediaFirst) / mediaFirst) * 100 : null;
const deltaLottiPct = firstTrend.n_lotti ? ((lastTrend.n_lotti - firstTrend.n_lotti) / firstTrend.n_lotti * 100) : null;
```

<div class="grid grid-cols-4">
  <div class="card"><h3>Lotti ${last}</h3><span class="big">${num(lastTrend.n_lotti)}</span></div>
  <div class="card"><h3>Importo complessivo</h3><span class="big">${numFix(lastTrend.importo_totale / 1e9, 0)} mld</span></div>
  <div class="card"><h3>Media per lotto</h3><span class="big">${euroCompact(mediaLotto)}</span></div>
  <div class="card"><h3>Δ lotti ${first}→${last}</h3><span class="big">${deltaLottiPct >= 0 ? "+" : ""}${numFix(deltaLottiPct, 0)}%</span></div>
</div>

## 1. Trend decennale: una crescita esponenziale

Dal ${first} al ${last} il numero di bandi pubblicati è cresciuto costantemente, con un'accelerazione marcata dal 2023 in poi. L'importo totale segue lo stesso trend.

```js
const plot = await import("npm:@observablehq/plot");
```

```js
display(plot.plot({
  title: `Bandi di gara ANAC — lotti per anno (${first}–${last})`,
  width: 800, height: 350,
  x: {tickFormat: String, label: null},
  y: {grid: true, label: "Lotti"},
  marks: [
    plot.lineY(trendN, {x: "anno", y: "lotti", stroke: "#3182bd", strokeWidth: 2, tip: true}),
    plot.dot(trendN, {x: "anno", y: "lotti", fill: "#3182bd"}),
    plot.ruleY([0])
  ]
}))
```

La discontinuità dal 2023 riflette l'effetto del nuovo Codice Appalti (D.Lgs. 36/2023), che ha alzato le soglie per l'affidamento diretto, moltiplicando il numero di bandi mentre l'importo medio si dimezza.

---

## 2. Il mix delle procedure: dal ${first} al ${last}

${testoAnacIntro(mix)}

```js
const mixTitolo = "Mix procedurale per anno (100%)";
// Titolo nella figura, come negli altri grafici della pagina, e non nel blocco.
const mixBlocco = html`<figure><h2>${mixTitolo}</h2>${renderBlock({
  type: "composition",
  x_label: null,
  y_label: "Quota su lotti",
  by_label: "tipo di procedura",
  normalize: true,
  groups: mix.gruppi,
  data: mix.righe.map((d) => ({ x: d.anno, group: d.gruppo, y: d.valore }))
}, { html, plot, width: Math.min(width, 800), fmt: num })}</figure>`;
// Il grafico del blocco ha una figura propria, senza titolo: il nome accessibile va assegnato qui.
mixBlocco.querySelector("figure figure > svg")?.setAttribute("aria-label", mixTitolo);
display(mixBlocco);
```

> ${testoAnacNota(mix)} ${notaEsclusi(mix.esclusi)}

---

## 3. Top stazioni appaltanti (${last})

Le stazioni appaltanti che gestiscono più bandi e valore. La Sezione Centrale ANAC (Consip e centrali di committenza) concentra la maggior parte della spesa.

```js
const { header, format } = tableFormat({
  denominazione: { label: "Stazione appaltante", fmt: "string" },
  n_lotti: { label: "Lotti", fmt: "num" },
  importo: { label: "Importo (€)", fmt: "euroCompact" }
});
```

```js
Inputs.table(saLast, {
  columns: ["denominazione", "n_lotti", "importo"],
  header, format, rows: 20, width: "100%",
  sort: "importo", reverse: true
})
```

---

## La domanda che resta

${testoAnacDomanda(mix)}

---

## Limiti

- **Copertura**: 2016-2025; i dati sono i bandi pubblicati, non i contratti effettivamente stipulati
- **Importi**: valori stimati a pubblicazione; 65% dei lotti non ha l'importo (`importo_lotto`) e i lotti con importo sospetto (`flag_importo_sospetto`: valore fuori scala o rapporto anomalo con la gara) sono esclusi dalle somme, ma restano nel conteggio dei lotti. È la definizione usata nella tabella annuale dei dati (`mart_annuale`).
- **Quote per procedura**: ${testoAnacLimiti(mix, trend)}
- **Urgenza**: il flag urgenza è spesso compilato come "NON APPLICABILE"; vanno lette con cautela
- **Stato**: la Sezione Centrale ANAC corrisponde alla sede ANAC competente, non alla localizzazione della stazione appaltante

---

## Risorse

- [ANAC - dati aperti](https://dati.anticorruzione.it/)
- [Query SQL — strumento esterno](https://dataciviclab-dashboard.streamlit.app/Query_SQL). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.
- [Pipeline](https://github.com/dataciviclab/dataset-incubator/tree/main/candidates/anac-bandi-gara)
