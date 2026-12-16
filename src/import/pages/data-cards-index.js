/**
 * data-cards-index.js — template dell'indice delle schede dataset (`/schede/`,
 * poi `/en/data-cards/`).
 *
 * Pagina pilota delle schede generate da catalogo + mart (`docs/dataset-card.md`).
 * Un solo template per le due lingue (U-05 lotto 3): cambiano i testi, il
 * percorso delle schede e l'ordinamento alfabetico per lingua.
 */

import { filePrefix, jsBlock, pageText } from "./page-kit.js";

export const TEXT = {
  it: {
    title: '"Schede dataset (pilota)"',
    h1: "Schede dataset — pilota",
    intro: "Schede **generate** da catalogo + mart: nessun data loader, nessuna query a GCS durante il build. Il modello è descritto in `docs/dataset-card.md`.",
    spanComment: "// Il periodo si legge dal primo blocco con un asse temporale (series/composition).",
    incubating: " · in incubazione",
    empty: "Nessuna scheda generata. Esegui <code>npm run cards</code> e ricarica.",
    note: "Le pagine curate esistenti restano su `/dataset/*`: questo pilota **non le sostituisce**.",
  },
  // Testi inglesi rivisti da Matteo (G3, 15/12/2026; U05_LOTTO3_TESTI_EN.md).
  en: {
    title: '"Dataset sheets (pilot)"',
    h1: "Dataset sheets — pilot",
    intro: "Sheets **generated** from the catalogue and data marts: no data loaders or GCS queries during the build. The model is described in `docs/dataset-card.md`.",
    spanComment: "// The period comes from the first block with a time axis (series/composition).",
    incubating: " · incubating",
    empty: "No sheets generated. Run <code>npm run cards</code> and reload.",
    note: "Existing curated pages remain at `/dataset/*`: this pilot **does not replace them**.",
  },
};

// Nome della scheda: in inglese `name_en` se scritto, altrimenti l'italiano con `lang="it"` (D-G).
const PAGE = {
  it: { dir: "schede", cards: "/schede/", collator: "it", sortName: "a.name", sortOther: "b.name", name: "${card.name}" },
  en: {
    dir: "en/data-cards",
    cards: "/en/data-cards/",
    collator: "en",
    sortName: "(a.name_en || a.name)",
    sortOther: "(b.name_en || b.name)",
    name: '${card.name_en || html`<span lang="it">${card.name}</span>`}',
  },
};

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

${T.intro}

${jsBlock([
  "display(",
  "  list.length",
  "    ? html`<ul>${list.map(",
  "        (card) => html`<li>",
  `          <a href="${P.cards}\${card.url_slug}">${P.name}</a>`,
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
