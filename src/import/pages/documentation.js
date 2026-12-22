/**
 * documentation.js — testi della documentazione tecnica per lingua (U-05 lotto 4).
 *
 * Indice (`/metodo/documentazione/`, poi `/en/methodology/documentation/`):
 * DocumentationPage di platform-prototype (U-03, D-FED-01), generato da
 * `renderIndex` in `scripts/build_docs.mjs`. Contorno delle guide: blocco di
 * attribuzione (`scripts/lib/content.mjs`), cornice (`scripts/frames.mjs`).
 * Un solo template per le due lingue: qui cambiano solo i testi. I testi
 * italiani sono quelli già pubblicati; gli inglesi quelli del prototipo dove
 * esistono, gli altri approvati in G3 (U05_LOTTO4_TESTI_EN.md).
 */

import { pendingLabelText } from "../i18n/strings.js";

/**
 * Etichette inglesi delle licenze di `catalog/content-sources.json`. Restano
 * fuori dal file delle fonti per non cambiare la provenienza italiana del
 * manifest; un'etichetta senza traduzione resta quella originale, marcata
 * come italiana (`lang="it"` e « · IT», FU-384-L1).
 */
export const LICENCE_EN = {
  "MIT, file LICENSE del repository di origine (© 2026 DataCivicLab)": "MIT, LICENSE file in the source repository (© 2026 DataCivicLab)",
};

/** Etichetta inglese della licenza; senza traduzione, l'originale marcato come italiano. */
export function licenceLabelEn(label, marker = "") {
  return Object.hasOwn(LICENCE_EN, label) ? LICENCE_EN[label] : `<span lang="it">${label}</span>${marker}`;
}

export const TEXT = {
  it: {
    title: "Documentazione tecnica",
    description: "Guide tecniche e di processo di DataCivicLab, mostrate dai repository di origine.",
    eyebrow: "Metodo · documentazione tecnica",
    h1: "Documentazione tecnica",
    lead: "Riferimento tecnico unico per gli strumenti open source e il contratto dati della pipeline DataCivicLab.",
    groups: { Iniziare: "Iniziare", Approfondire: "Approfondire", Reference: "Reference" },
    tools: [
      ["source-observatory", "Monitoraggio delle fonti pubbliche italiane: il workflow Radar programma ogni giorno un controllo delle fonti monitorate"],
      ["source-check", "Valutazione di copertura, formati e fattibilità di una fonte (esiti: intake, watchlist, no-go)"],
      ["dataset-incubator", "Incubazione dataset con contratto dataset.yml, sql/clean.sql e sql/mart.sql (RAW → CLEAN → MART)"],
      ["toolkit", "Esecuzione pipeline raw → clean → mart, validazione e sincronizzazione su GCS e registry"],
      ["Data Explorer (Observable Framework)", "Sito statico di esplorazione con pagine /dataset/<slug> e /schede/<slug>"],
      [".github (workflow condivisi)", "Automazioni condivise su Pull Request e post-merge tra i repository dell’organizzazione"],
    ],
    toc: [["strumenti", "Strumenti open source"], ["contratto", "Contratto dataset.yml & SQL"], ["guide", "Guide versionate"], ["console-sql", "Console SQL in Lab Ops"]],
    tree: [
      "datasets/&lt;slug&gt;/",
      "├── dataset.yml        # fonte, schema atteso, licenza, periodo, metadati",
      "├── sql/",
      "│   ├── clean.sql      # RAW  -&gt; CLEAN (tipizzazione, chiavi, normalizzazione)",
      "│   └── mart.sql       # CLEAN -&gt; MART (tabelle analitiche per Data Explorer)",
      "└── README.md          # note metodologiche, limiti noti e citazione fonte",
    ],
    toolsTitle: "1. Strumenti open source del laboratorio",
    contractTitle: "2. Contratto tecnico dataset-incubator",
    contractText: "Ogni dataset incubato rispetta una struttura standard verificata automaticamente in Pull Request e processata dal toolkit dopo il merge verso Google Cloud Storage e il registry. Il Data Explorer (sito statico Observable Framework) genera quindi le pagine /dataset/&lt;slug&gt; e /schede/&lt;slug&gt;.",
    guidesTitle: "3. Guide versionate",
    guidesSync: `Le guide provengono dai repository di origine: ogni pagina riporta in coda la fonte e la licenza.`,
    guidesIntro: "Guide per partecipare e lavorare con il Lab, mostrate dai repository di origine con fonte, commit e licenza.",
    sqlTitle: "4. Console SQL dimostrativa",
    sqlText: "La Console SQL dell'area tecnica Lab Ops, pensata per ispezionare le query sugli schemi del catalogo e del radar fonti, non è disponibile al momento.",
    sqlPendingTitle: "Strumenti tecnici del laboratorio",
    sqlPending: `Console SQL in Lab Ops ${pendingLabelText("sqlQuery", "it")}`,
    tocAria: "Indice documentazione",
    tocTitle: "In questa pagina",
    asideTitle: "Come funzionano le pagine",
    asideText: "Le pagine dell’Explorer sono statiche, con alcune parti interattive; al primo accesso seguono il tema chiaro o scuro del tuo sistema.",
    asidePendingTitle: "Strumenti tecnici del laboratorio",
    asidePending: `Area tecnica Lab Ops ${pendingLabelText("labOps", "it")}`,
    // Contorno delle guide.
    frameEyebrow: "Metodo · documentazione tecnica",
    related: [["documentation", "Documentazione tecnica"], ["methodology", "Metodo"], ["guide:come-contribuire", "Come contribuire"]],
    attribution: ({ url, label, licence }) =>
      `Fonte: <a href="${url}">${label}</a>.${licence ? ` Licenza: <a href="${licence.url}">${licence.label}</a>.` : ""} Il contenuto è mostrato come nel repository di origine, con i link adattati alla nuova piattaforma.`,
    imageMissing: (label) => (label ? `_(immagine non disponibile: ${label})_` : "_(immagine non disponibile)_"),
  },
  en: {
    title: "Technical documentation",
    description: "DataCivicLab's technical and process guides, sourced from their original repositories.",
    eyebrow: "Methodology · technical documentation",
    h1: "Technical documentation",
    lead: "Single technical reference for the open source tools and data contract of the DataCivicLab pipeline.",
    groups: { Iniziare: "Getting started", Approfondire: "Going further", Reference: "Reference" },
    tools: [
      ["source-observatory", "Monitoring of Italian public sources: the Radar workflow schedules a daily check of the monitored sources"],
      ["source-check", "Evaluation of source coverage, formats, and feasibility (outcomes: intake, watchlist, no-go)"],
      ["dataset-incubator", "Dataset incubation with the dataset.yml, sql/clean.sql, and sql/mart.sql contract (RAW → CLEAN → MART)"],
      ["toolkit", "Pipeline runner for raw → clean → mart, validation, GCS sync, and registry updates"],
      ["Data Explorer (Observable Framework)", "Static exploration site with /dataset/<slug> and /schede/<slug> pages"],
      [".github (shared workflows)", "Shared automations for pull requests and post-merge steps across the organisation’s repositories"],
    ],
    toc: [["strumenti", "Open source tools"], ["contratto", "dataset.yml & SQL contract"], ["guide", "Versioned guides"], ["console-sql", "SQL Console in Lab Ops"]],
    tree: [
      "datasets/&lt;slug&gt;/",
      "├── dataset.yml        # source, expected schema, licence, period, metadata",
      "├── sql/",
      "│   ├── clean.sql      # RAW  -&gt; CLEAN (typing, keys, normalisation)",
      "│   └── mart.sql       # CLEAN -&gt; MART (analytical tables for Data Explorer)",
      "└── README.md          # methodology notes, known limitations, and source citation",
    ],
    toolsTitle: "1. Open source lab tools",
    contractTitle: "2. dataset-incubator technical contract",
    contractText: "Every incubated dataset follows a standard layout, validated automatically in pull requests and processed by toolkit after merge to Google Cloud Storage and the registry. The Data Explorer (a static Observable Framework site) then generates the /dataset/&lt;slug&gt; and /schede/&lt;slug&gt; pages.",
    guidesTitle: "3. Versioned guides",
    guidesSync: `The guides come from their source repositories: each page ends with its source and licence.`,
    guidesIntro: "Guides for taking part in the Lab and working with it, sourced from their original repositories with source, commit, and licence. The English versions are reviewed translations of the Italian originals.",
    sqlTitle: "4. Demo SQL console",
    sqlText: "The SQL Console in the Lab Ops technical area, designed for inspecting queries on the catalogue and source radar schemas, is not currently available.",
    sqlPendingTitle: "The Lab's technical tools",
    sqlPending: `SQL Console in Lab Ops ${pendingLabelText("sqlQuery", "en")}`,
    tocAria: "Documentation index",
    tocTitle: "On this page",
    asideTitle: "How the pages work",
    asideText: "The Explorer’s pages are static, with some interactive parts; on your first visit they follow your system’s light or dark theme.",
    asidePendingTitle: "The Lab's technical tools",
    asidePending: `Lab Ops workbench ${pendingLabelText("labOps", "en")}`,
    frameEyebrow: "Methodology · technical documentation",
    related: [["documentation", "Technical documentation"], ["methodology", "Methodology"], ["guide:come-contribuire", "How to contribute"]],
    attribution: ({ url, label, licence, commit, marker }) =>
      `Source: <a href="${url}" hreflang="it">${label}${marker}</a> (Italian original, commit ${commit}).${licence ? ` Licence: <a href="${licence.url}">${licenceLabelEn(licence.label, marker)}</a>.` : ""} English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.`,
    imageMissing: (label) => (label ? `_(image not available: ${label})_` : "_(image not available)_"),
  },
};
