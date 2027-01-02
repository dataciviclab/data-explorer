/**
 * theme.js — template della pagina tematica (`/temi/:slug`, poi
 * `/en/themes/:slug`).
 *
 * Il prototipo non ha pagine tema (D-U03-TEMI-01, opzione A): il corpo usa i
 * componenti del catalogo (`mountTheme` di `src/import/explorer.js`) dentro la
 * cornice di `scripts/frames.mjs`. Una sola pagina parametrica per tutti i
 * temi e un solo template per le due lingue (U-05 lotto 3).
 */

import { filePrefix, jsBlock, mountLocale, pageText, rootPrefix } from "./page-kit.js";

export const TEXT = {
  it: {
    title: "Tema",
    datasets: "Dataset del tema",
    sourceNote: "",
    others: "Esplora per tema",
    notFound: "Tema non trovato",
    titleComment: "// Il frontmatter è statico: il titolo del tab si imposta qui (SEO/tab).",
    tabTitle: "theme.name",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: "Theme",
    datasets: "Datasets in this theme",
    // Fallback dichiarato (D-G): stessa nota approvata per il catalogo inglese (B1).
    sourceNote: "Dataset names, themes and descriptions are shown in their original Italian unless an English translation is available.",
    others: "Explore by theme",
    notFound: "Theme not found",
    titleComment: "// Static front matter: the tab title is set here (SEO/tab).",
    // Nome inglese se scritto in themes.json, altrimenti l'italiano (D-G).
    tabTitle: "theme.name_en ?? theme.name",
  },
};

const PAGE = { it: { dir: "temi" }, en: { dir: "en/themes" } };

/** Markdown della pagina tematica nella lingua richiesta (uguale per ogni slug). */
export function renderThemePage(locale = "it") {
  const T = pageText(TEXT, locale, "Tema");
  const P = PAGE[locale] ?? PAGE.it;
  const root = rootPrefix(P.dir);
  const files = filePrefix(P.dir);
  return `---
title: ${T.title}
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
<div class="dcl-sec is-tight"><h2 class="dcl-h3-lg">${T.datasets}</h2>${T.sourceNote ? `<p class="dcl-source-note">${T.sourceNote}</p>` : ""}<div id="dcl-theme-datasets"></div></div>
<div class="dcl-sec is-tight"><h2 class="dcl-h3-lg">${T.others}</h2><div id="dcl-theme-others" class="dcl-topic-grid"></div></div>
</div>

${jsBlock([
  `import {mountTheme} from "${root}import/explorer.js";`,
  `const schede = FileAttachment("${files}data/cards.json").json();`,
  `const catalog = await FileAttachment("${files}data/catalog.json").json();`,
  `const themes = await FileAttachment("${files}data/themes.json").json();`,
  "const slug = observable.params.slug;",
  "const theme = themes.find((t) => t.slug === slug);",
  `if (!theme) throw new Error(\`${T.notFound}: \${slug}\`);`,
  "",
  T.titleComment,
  `document.title = ${T.tabTitle};`,
  `mountTheme({theme, catalog, themes, cards: await schede${mountLocale(locale)}});`,
])}
`;
}
