---
title: "Scheda dataset"
toc: false
---

```js
import { num, euroCompact, pct, numFix } from "../import/format-utils.js";
import { loadItalianRegions, loadItalianProvinces } from "../import/geo-utils.js";
import { renderBlocks } from "../import/blocks.js";
import { confiniMappa } from "../import/geometrie.js";
```

```js
// Un solo file statico per tutte le schede: il build non interroga GCS.
const cards = await FileAttachment("../data/cards.json").json();
const slug = observable.params.slug;
const card = cards[slug];
if (!card) throw new Error(`Scheda non trovata: ${slug}`);

const stageLabel = card.published ? "Pubblicato" : "In incubazione";
const fmt = (value, format) => {
  if (value == null) return "—";
  if (format === "euroCompact") return euroCompact(value);
  if (format === "mlnEur") return `${num(value)} mln €`;
  if (format === "pct") return pct(value);
  if (format === "deltaPct") return `${value >= 0 ? "+" : ""}${numFix(value, 1)}%`;
  return num(value);
};
```

# ${card.name}

```js
display(html`<p style="margin-top:-0.4rem; color:var(--theme-foreground-muted)">
  ${stageLabel}${card.theme ? html` · <a href="/temi/${card.theme}">${card.theme_name || card.theme}</a>` : card.category ? ` · ${card.category}` : ""}${card.registry_source ? ` · ${card.registry_source}` : ""}${card.source_id ? ` · fonte ${card.source_id}` : ""}
</p>`);
```

```js
if (card.description) display(html`<p style="font-size:1.05rem; line-height:1.6">${card.description}</p>`);
```

```js
if (card.intro) display(html`<p style="line-height:1.6">${card.intro}</p>`);
```

```js
if ((card.warnings || []).length) display(html`<div class="note" style="border-left:3px solid #d95f0e; padding:0.6rem 0.9rem; background:var(--theme-background-alt); border-radius:0 8px 8px 0;">
  <strong>Scheda in preparazione.</strong> ${(card.warnings || []).join(" ")}
</div>`);
```

```js
const plot = await import("npm:@observablehq/plot");
```

```js
// La geometria si carica solo se la scheda ha una mappa, e solo quella che serve.
// `geometrie`: provenienza dei confini, un id di geometrie.js per livello.
const mappe = (card.blocks || []).filter((block) => block.type === "map");
const geometrie = {};
let geo = null;
if (mappe.some((block) => (block.level || "regioni") === "regioni")) {
  geometrie.regioni = "istat-regioni-2026";
  const topo = await FileAttachment("../data/regioni.topojson").json();
  geo = { ...(await loadItalianRegions(topo)), geometrie };
}
if (mappe.some((block) => block.level === "nuts3")) {
  geometrie.nuts3 = "gisco-nuts3-2021-60m";
  const nuts3 = await FileAttachment("../data/nuts3-2021-60M.geojson").json();
  geo = { ...(geo || {}), nuts3, geometrie };
}
if (mappe.some((block) => block.level === "province")) {
  geometrie.province = "istat-province-2026";
  const topo = await FileAttachment("../data/province.topojson").json();
  geo = { ...(geo || {}), ...(await loadItalianProvinces(topo)), geometrie };
}
```

```js
// Anni disponibili nella scheda: dalle serie e dalle classifiche già calcolate.
const anni = [
  ...new Set(
    (card.blocks || []).flatMap((b) => {
      if (b.type === "series") return (b.data || []).map((p) => p.x);
      if (b.type === "ranking") return (b.data || []).map((r) => r.year);
      return [];
    })
  ),
].filter((a) => Number.isInteger(a)).sort((a, b) => b - a);
// Default sull'anno delle classifiche: una serie può arrivare più avanti
// (2025) di una classifica (2024), e partire dall'anno sbagliato mostra
// «nessun dato» invece della scheda.
const anniClassifica = (card.blocks || [])
  .filter((b) => b.type === "ranking" && b.year)
  .map((b) => b.year);
const annoDefault = anniClassifica.length ? Math.max(...anniClassifica) : anni[0];
const anno = anni.length > 1
  ? view(Inputs.select(anni, {label: "Anno", value: annoDefault, format: (a) => String(a)}))
  : null;
```

```js
// `d3` e `html`/`plot`/`resize` sono builtin della standard library di
// Framework: si risolvono per nome, senza import. Serve alla proiezione
// equal-area della mappa NUTS3 — se lo si toglie, la mappa non rompe:
// cade sul mercator del fallback, in silenzio.
// `resize` dà la larghezza della colonna; il `width` di Framework è quella
// di tutta la pagina, e i grafici finivano rimpiccioliti accanto alla barra laterale.
display(resize((width) => html`<div class="dcl-blocks">${renderBlocks(card.blocks, { html, plot, width, fmt, geo, d3, anno })}</div>`));
```

---

## Colonne del dataset clean

<p style="opacity:0.75; font-size:0.92rem">Le descrizioni sono quelle dichiarate nei metadati del dataset; quelle mancanti non vengono dedotte.</p>

```js
// Tabella statica (niente Inputs): le pagine dinamiche OF non iniettano
// le dipendenze npm/Inputs. Il dizionario completo resta nel card JSON.
// Cinque colonne non stanno in 375px: senza il contenitore lo scorrimento
// orizzontale se lo prendeva tutta la pagina (misurato: +170px di documento).
display(html`<div class="tabella-scroll"><table>
  <thead><tr><th>Colonna</th><th>Tipo</th><th>Ruolo</th><th>Tipo semantico</th><th>Descrizione</th></tr></thead>
  <tbody>${(card.dictionary || []).slice(0, 20).map((c) => html`<tr>
    <td><code>${c.name}</code></td>
    <td>${c.type ?? ""}</td>
    <td>${c.role ?? ""}</td>
    <td>${c.semantic_type ?? ""}</td>
    <td>${c.description || "—"}</td>
  </tr>`)}</tbody>
</table></div>
<p style="opacity:0.75; font-size:0.9rem">${(card.dictionary || []).length} colonne in totale (prime 20 mostrate).</p>`);
```

---

## Provenienza e dati

```js
display(html`<div class="grid grid-cols-3">
  <div class="card"><h3>Righe clean</h3><span class="big">${card.rows_clean ? num(card.rows_clean) : "—"}</span></div>
  <div class="card"><h3>Periodo dichiarato</h3><span class="big" style="font-size:1.1rem">${card.period.start ?? "?"}–${card.period.end ?? "?"}</span></div>
  <div class="card"><h3>Ultima esecuzione</h3><span class="big" style="font-size:1.1rem">${card.run?.finished_at ? card.run.finished_at.slice(0, 10) : "—"}</span></div>
</div>`);
```

```js
display(html`<ul>
  <li><strong>Mart della scheda</strong>: ${(card.marts || []).length ? html`${(card.marts || []).map((mart) => html`<code>${mart}</code> `)}` : "—"}</li>
  <li><strong>Fonte</strong>: ${card.source_url ? html`<a href="${card.source_url}">${card.source || card.source_id}</a>` : (card.source || card.source_id || "—")}</li>
  <li><strong>Licenza</strong>: ${card.license ? `${card.license} (dichiarata, non verificata)` : "non dichiarata"}</li>${confiniMappa(geometrie, "it", html)}
  <li><strong>Pipeline</strong>: ${card.links.pipeline ? html`<a href="${card.links.pipeline}">${card.registry_source}</a>` : "—"}</li>
  <li><strong>Parquet clean</strong>: ${card.links.parquet ? "download non disponibile (licenza e percorso da verificare)" : "—"}</li>
  <li><a href="${card.links.query}">Query SQL — strumento esterno</a>. Potrebbe essere necessario accedere. Seleziona manualmente il dataset.</li>
</ul>`);
```

```js
if ((card.notes || []).length) display(html`<h2>Limiti</h2><ul>${(card.notes || []).map((note) => html`<li>${note}</li>`)}</ul>`);
```
