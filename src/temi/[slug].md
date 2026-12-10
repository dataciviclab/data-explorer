---
title: Tema
---

<!-- Pagina tematica (D-U03-TEMI-01, opzione A). Il prototipo non ha pagine
tema: il corpo usa i componenti del catalogo (src/import/explorer.js) dentro
la cornice di scripts/frames.mjs, che porta titolo e descrizione del tema.
Una sola pagina per tutti i temi: il contenuto editoriale (nome, descrizione,
intro) viene da catalog/themes.json, numeri e dataset dal catalogo. Aggiungere
un tema = una voce in themes.json, nessun file da scrivere. -->

<div class="dcl-page dcl-inst-main is-8">
<p id="dcl-theme-intro" class="dcl-text-sm dcl-measure"></p>
<dl id="dcl-theme-indicators" class="dcl-ind-grid"></dl>
<div class="dcl-sec is-tight"><h2 class="dcl-h3-lg">Dataset del tema</h2><div id="dcl-theme-datasets"></div></div>
<div class="dcl-sec is-tight"><h2 class="dcl-h3-lg">Esplora per tema</h2><div id="dcl-theme-others" class="dcl-topic-grid"></div></div>
</div>

```js
import {mountTheme} from "../import/explorer.js";
const catalog = await FileAttachment("../data/catalog.json").json();
const themes = await FileAttachment("../data/themes.json").json();
const slug = observable.params.slug;
const theme = themes.find((t) => t.slug === slug);
if (!theme) throw new Error(`Tema non trovato: ${slug}`);

// Il frontmatter è statico: il titolo del tab si imposta qui (SEO/tab).
document.title = theme.name;
mountTheme({theme, catalog, themes});
```
