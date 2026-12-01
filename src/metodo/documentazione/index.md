---
title: Documentazione
head: '<meta name="description" content="Guide tecniche e di processo di DataCivicLab, mostrate dai repository di origine.">'
toc: false
---

```js
const manifest = await FileAttachment("../../data/content-manifest.json").json();
const groups = ["Iniziare", "Approfondire", "Reference"];
```

# Documentazione

Guide per partecipare e lavorare con il Lab. Le pagine sono generate in fase di build dai file Markdown dei repository di origine: ogni pagina riporta in coda la fonte e la licenza.

```js
display(html`${groups.map((g) => {
  const pages = manifest.pages.filter((p) => p.group === g);
  return pages.length
    ? html`<h2>${g}</h2><ul>${pages.map((p) => html`<li><a href="${p.path}">${p.title}</a>${p.description ? html` — ${p.description}` : ""}</li>`)}</ul>`
    : "";
})}`);
```
