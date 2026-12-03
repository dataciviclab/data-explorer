---
title: Progetti
head: '<meta name="description" content="I progetti del DataCivicLab: repo, dataset e pagine pubbliche, generati dal catalogo.">'
toc: false
---

```js
const projects = await FileAttachment("../data/projects.json").json();
const catalog = await FileAttachment("../data/catalog.json").json();
// Lo stato pubblico è quello del catalogo Explorer (include le schede),
// non quello del solo topic_index di ACB.
const byUrl = new Map(catalog.datasets.map((d) => [d.url_slug, d]));
const list = projects.projects.map((p) => ({
  ...p,
  n_published: p.datasets.filter(
    (d) => byUrl.get(d.url_slug)?.published ?? d.published
  ).length,
}));
const featured = list.filter((p) => p.featured);
const domini = ["Tutti", ...new Set(list.map((p) => p.domain).filter(Boolean))].sort();
```

# Progetti

**I progetti del Lab**, con i dataset che producono. Ogni progetto parte da una domanda civica e produce dati aperti e riproducibili.

Questa pagina è generata dal catalogo: i numeri vengono dai registry dei repo, non da un elenco scritto a mano. Filtra per dominio o cerca un progetto.

```js
display(
  featured.length
    ? html`<div class="grid grid-cols-2">${featured.map(
        (p) => html`<div class="card">
          <h3><a href="/progetti/${p.slug}">${p.name}</a></h3>
          <p>${p.hook || p.description}</p>
          <p><small>${p.n_datasets} dataset · ${p.n_published} pubblicati</small></p>
        </div>`
      )}</div>`
    : null
);
```

```js
const dominio = view(Inputs.select(domini, {label: "Dominio", value: "Tutti"}));
```

```js
const search = view(Inputs.search(list, {placeholder: "Cerca un progetto\u2026"}));
```

```js
const filtrati = search.filter((p) => dominio === "Tutti" || p.domain === dominio);
```

```js
display(
  Inputs.table(filtrati, {
    columns: ["name", "domain", "n_datasets", "n_published", "clean_rows", "period"],
    header: {
      name: "Progetto",
      domain: "Dominio",
      n_datasets: "Dataset",
      n_published: "Pubblicati",
      clean_rows: "Righe clean",
      period: "Periodo"
    },
    format: {
      name: (d, i, rows) =>
        html`<a href="/progetti/${rows[i].slug}">${d}</a>${rows[i].status === "reference" ? " (storico)" : ""}`,
      clean_rows: (d) => (d == null ? "\u2014" : d.toLocaleString("it-IT")),
      period: (p) => (p && p.start && p.end ? `${p.start}\u2013${p.end}` : "\u2014")
    },
    rows: 20,
    sort: "n_datasets",
    reverse: true
  })
);
```

---

Le pagine progetto sono additive: le pagine dataset curate restano su `/dataset/*`, le schede su `/schede/*`.
