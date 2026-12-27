/**
 * data-cards-index.js — template dell'indice delle schede dataset (`/schede/`,
 * poi `/en/data-cards/`).
 *
 * Pagina pilota delle schede generate da catalogo + mart (`docs/dataset-card.md`).
 * Un solo template per le due lingue (U-05 lotto 3): cambiano i testi, il
 * percorso delle schede e l'ordinamento alfabetico per lingua.
 */

import { MIGRATED, localizedHref } from "../i18n/routes.js";
import { filePrefix, jsBlock, pageText } from "./page-kit.js";

export const TEXT = {
  it: {
    title: '"Schede dataset"',
    h1: "Schede dataset",
    intro: "Ogni scheda riassume un dataset del catalogo: dati principali, provenienza, licenza dichiarata e limiti.",
    spanComment: "// Il periodo si legge dal primo blocco con un asse temporale (series/composition).",
    incubating: " · in incubazione",
    empty: "Nessuna scheda disponibile.",
    note: "Per alcuni dataset è disponibile anche una pagina di analisi, raggiungibile dal catalogo.",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: '"Dataset sheets"',
    h1: "Dataset sheets",
    intro: "Each sheet summarises a dataset in the catalogue: key figures, provenance, declared licence and limitations.",
    spanComment: "// The period comes from the first block with a time axis (series/composition).",
    incubating: " · incubating",
    empty: "No dataset sheets available.",
    note: "Some datasets also have an analysis page, available from the catalogue.",
  },
};

// `formerAnchor`: ancora del titolo precedente, conservata per i collegamenti già in circolazione.
// Sta sul paragrafo: un elemento vuoto al suo interno farebbe omettere la description (seo.mjs, `hasRuntimeHoles`).
// Nome della scheda: in inglese `name_en` se scritto, altrimenti l'italiano con `lang="it"` (D-G).
const PAGE = {
  it: { dir: "schede", formerAnchor: "schede-dataset-pilota", cards: "/schede/", collator: "it", sortName: "a.name", sortOther: "b.name", name: "${card.name}" },
  en: {
    dir: "en/data-cards",
    formerAnchor: "dataset-sheets-pilot",
    cards: "/en/data-cards/",
    collator: "en",
    sortName: "(a.name_en || a.name)",
    sortOther: "(b.name_en || b.name)",
    name: '${card.name_en || html`<span lang="it">${card.name}</span>`}',
  },
};

/** Prefisso del link di una scheda: per gli slug migrati, quello della pagina unificata. */
export function cardsPrefix(P, locale, migrated = MIGRATED) {
  if (!migrated.length) return P.cards;
  const unified = localizedHref("catalog-detail", locale, { slug: "" }).href;
  return `\${${JSON.stringify(migrated)}.includes(card.url_slug) ? "${unified}" : "${P.cards}"}`;
}

/** Markdown dell'indice delle schede nella lingua richiesta. */
export function renderDataCardsIndexPage(locale = "it") {
  const T = pageText(TEXT, locale, "Schede dataset");
  const P = PAGE[locale] ?? PAGE.it;
  const files = filePrefix(P.dir);
  return `---
title: ${T.title}
toc: false
---

${jsBlock([
  `const cards = await FileAttachment("${files}data/cards.json").json();`,
  `const list = Object.values(cards).sort((a, b) => ${P.sortName}.localeCompare(${P.sortOther}, "${P.collator}"));`,
  "",
  T.spanComment,
  "const span = (card) => {",
  '  const block = (card.blocks || []).find((b) => b.type === "series" || b.type === "composition");',
  "  const data = block?.data || [];",
  '  return data.length ? ` · ${data[0].x}–${data[data.length - 1].x}` : "";',
  "};",
])}

# ${T.h1}

<p id="${P.formerAnchor}">${T.intro}</p>

${jsBlock([
  "display(",
  "  list.length",
  "    ? html`<ul>${list.map(",
  "        (card) => html`<li>",
  `          <a href="${cardsPrefix(P, locale)}\${card.url_slug}">${P.name}</a>`,
  `          \${card.published ? "" : "${T.incubating}"}\${span(card)}`,
  "        </li>`",
  "      )}</ul>`",
  `    : html\`<p>${T.empty}</p>\``,
  ");",
])}

---

${T.note}
`;
}
