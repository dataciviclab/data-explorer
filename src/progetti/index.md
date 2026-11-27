---
title: Progetti
head: '<meta name="description" content="I progetti del DataCivicLab: repo, dataset e pagine pubbliche, generati dal catalogo.">'
toc: false
---

```js
const projects = await FileAttachment("../data/projects.json").json();
const list = projects.projects;
const featured = list.filter((p) => p.featured);
const domini = ["Tutti", ...new Set(list.map((p) => p.domain).filter(Boolean))].sort();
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
      name: (d, i, rows) => html`<a href="/progetti/${rows[i].slug}">${d}</a>`,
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
