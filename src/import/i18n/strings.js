/**
 * strings.js — dizionario centralizzato IT/EN dell'interfaccia (U-05, D-G).
 *
 * Interfaccia condivisa: navigazione, header, footer, pulsanti, etichette,
 * messaggi, ricerca, stati. Le chiavi italiane riproducono i testi già
 * pubblicati della shell (U-03), le inglesi quelli di `src/i18n/en.json` e
 * dei componenti di platform-prototype, dove esistono. Le due lingue hanno le
 * stesse chiavi (verificato dai test).
 *
 * La prosa delle pagine non sta qui: va nei Markdown paralleli (`src/en/…`).
 */

import { normalizeLocale } from "./locale.js";

export const STRINGS = {
  it: {
    route: {
      home: "DataCivicLab",
      explorer: "Esplora",
      catalog: "Catalogo dataset",
      observatories: "Osservatori",
      visualizations: "Visualizzazioni",
      projects: "Progetti",
      methodology: "Metodo",
      collaborations: "Collaborazioni",
      about: "Chi siamo e team",
      community: "Community open source",
      documentation: "Documentazione tecnica",
      contacts: "Contatti e Domanda civica",
      labOps: "Lab Ops",
      dataCards: "Schede dataset",
    },
    pending: {
      observatories: "Osservatorio fonti: I-17 (#7)",
      visualizations: "Visualizzazioni: I-13 (#16)",
      labOps: "Lab Ops: I-20 (#19)",
      label: "· in arrivo",
    },
    labSub: {
      collaborations: "Enti, PA, fondazioni e organizzazioni",
      about: "Membri, principi e governance",
      community: "Partecipazione libera e gratuita",
      documentation: "Strumenti open source e contratto dataset.yml",
      visualizations: "Grafici, mappa GeoJSON e tabelle",
      contacts: "Canali ufficiali e Domanda civica",
    },
    footerColumns: {
      platform: "Piattaforma",
      participate: "Partecipa e collabora",
      tech: "Area tecnica e standard",
    },
    text: {
      skipLink: "Salta al contenuto principale",
      globalSearch: "Ricerca globale",
      openSearch: "Apri ricerca globale",
      lab: "Il Lab",
      ctaQuestion: "Proponi una domanda",
      openMenu: "Apri menu di navigazione",
      taglineShort: "Progetto civico open source sui dati pubblici italiani",
      footerSub: "Laboratorio di competenze sui dati pubblici italiani. Conoscenza come bene comune, trasparenza, indipendenza della ricerca e collaborazione aperta.",
      footerMeta: "Catalogo aggiornato al",
      footerOpenNote: "Codice, metodi e standard aperti",
      footerSnapshot: "Snapshot dei dati",
      footerStatement: "DataCivicLab è un progetto civico open source.",
      newTab: "si apre in una nuova scheda",
    },
    aria: {
      language: "Lingua",
      themeGroup: "Selettore tema",
      mainNav: "Navigazione principale",
      mobileNav: "Navigazione mobile",
      footerNav: "Collegamenti del sito",
      breadcrumb: "Percorso di navigazione",
      homepage: "DataCivicLab Homepage",
      githubUtility: "DataCivicLab su GitHub",
      githubFooter: "GitHub DataCivicLab (si apre in una nuova scheda)",
      backToTop: "Torna su, all’inizio della pagina",
    },
    lang: {
      it: "Italiano",
      en: "English",
      enPending: "English — U-05 (#11)",
      itPending: "Italiano",
      itShort: "IT",
      inItalian: "(in italiano)",
    },
    theme: {
      system: "Tema di sistema",
      light: "Tema chiaro",
      dark: "Tema scuro",
    },
    footer: {
      github: "GitHub",
      backToTop: "Torna su",
    },
    breadcrumb: { home: "Home" },
    frame: { tocAria: "Indice della pagina", toc: "In questa pagina", metadata: "Scheda metadati", links: "Collegamenti", related: "Approfondimenti collegati", themeEyebrow: "Data Explorer · tema" },
    // Cornici di schede e pagine dataset (scripts/frames.mjs).
    datasetFrame: {
      cardsEyebrow: "Data Explorer · schede dataset",
      badge: "Generato dal catalogo · catalog.json",
      cardTitle: "Scheda · ",
      noTheme: "Senza tema",
      noticeTitle: "Licenza: da verificare",
      noticeText: "La licenza di questo dataset non è ancora registrata nel catalogo. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
      pendingTitle: "Download e licenza",
      pendingText: "I file scaricabili e la licenza verificata di questo dataset arrivano con I-12 (#14): qui non si pubblicano download non verificati.",
      source: "Fonte",
      coverage: "Copertura",
      status: "Stato",
      published: "Pubblicato in Explorer",
      incubating: "In incubazione",
      license: "Licenza",
      licenseToVerify: "Da verificare",
      updated: "Aggiornamento",
      datasetPage: "Pagina del dataset",
      themePrefix: "Tema: ",
      listTitle: "Altri dataset nel catalogo",
    },
    search: {
      placeholder: "Cerca progetti, dataset, pagine...",
      clear: "Cancella la ricerca",
      close: "Chiudi",
      groupProjects: "Progetti e analisi",
      groupDatasets: "Dataset nel catalogo",
      groupPages: "Pagine della piattaforma",
      hint: "Digita almeno 2 caratteri per cercare tra le {projects} schede progetto, i {datasets} dataset pubblicati e le {pages} pagine. Le fonti dell'Osservatorio arrivano con l'indice unico (U-07).",
      noResults: "Nessun risultato trovato per",
      noResultsHint: "Prova con un tema (rifiuti, energia, sanita) o uno slug (ispra-emissioni-ghg).",
      // B11: riepilogo breve per la regione di stato (letto una volta per pausa di digitazione).
      status: "Risultati trovati: {n} (progetti {projects}, dataset {datasets}, pagine {pages})",
      linkProjects: "Progetti",
      linkCatalog: "Catalogo dataset",
    },
    table: {
      rowsAll: "Seleziona tutte le righe",
      rowOne: "Seleziona la riga",
      scrollCode: "Blocco di codice scorrevole",
      scrollTable: "Tabella scorrevole",
    },
  },
  en: {
    route: {
      home: "DataCivicLab",
      explorer: "Explore",
      catalog: "Dataset catalogue",
      observatories: "Observatories",
      visualizations: "Visualisations",
      projects: "Projects",
      methodology: "Methodology",
      collaborations: "Collaborations",
      about: "About & team",
      community: "Open source community",
      documentation: "Technical documentation",
      contacts: "Contacts & Civic Question",
      labOps: "Lab Ops",
      dataCards: "Dataset sheets",
    },
    pending: {
      observatories: "Source observatory: I-17 (#7)",
      visualizations: "Visualisations: I-13 (#16)",
      labOps: "Lab Ops: I-20 (#19)",
      label: "· coming soon",
    },
    labSub: {
      collaborations: "Public bodies, institutions & partners",
      about: "Members, principles & governance",
      community: "Free and open participation",
      documentation: "Open source tools & dataset.yml contract",
      visualizations: "Charts, GeoJSON map & tables",
      contacts: "Official channels & Civic Question",
    },
    footerColumns: {
      platform: "Platform",
      participate: "Participate & collaborate",
      tech: "Technical area & standards",
    },
    text: {
      skipLink: "Skip to main content",
      globalSearch: "Global search",
      openSearch: "Open global search",
      lab: "The Lab",
      ctaQuestion: "Ask a question",
      openMenu: "Open navigation menu",
      taglineShort: "Open source civic project on Italian public data",
      footerSub: "A competency lab on Italian public data. Knowledge as a commons, transparency, independent research, and open collaboration.",
      footerMeta: "Catalogue updated as of",
      footerOpenNote: "Open code, methods, and standards",
      footerSnapshot: "Data snapshot",
      footerStatement: "DataCivicLab is an open source civic project.",
      newTab: "opens in a new tab",
    },
    aria: {
      language: "Language",
      themeGroup: "Theme selector",
      mainNav: "Main navigation",
      mobileNav: "Mobile navigation",
      footerNav: "Site links",
      breadcrumb: "Breadcrumb",
      homepage: "DataCivicLab Homepage",
      githubUtility: "DataCivicLab on GitHub",
      githubFooter: "DataCivicLab on GitHub (opens in a new tab)",
      backToTop: "Back to top of the page",
    },
    lang: {
      it: "Italiano",
      en: "English",
      enPending: "English — U-05 (#11)",
      itPending: "Italiano",
      itShort: "IT",
      inItalian: "(in Italian)",
    },
    theme: {
      system: "System theme",
      light: "Light theme",
      dark: "Dark theme",
    },
    footer: {
      github: "GitHub",
      backToTop: "Back to top",
    },
    breadcrumb: { home: "Home" },
    // Etichette delle cornici di pagina (U-05 lotto 3, B2; G3 del 16/12/2026).
    frame: { tocAria: "Page contents", toc: "On this page", metadata: "Metadata", links: "Links", related: "Related content", themeEyebrow: "Data Explorer · theme" },
    // Testi rivisti da Matteo (G3, 16/12/2026; U05_LOTTO3_B2_TESTI_EN.md §8); stati e licenza da B1.
    datasetFrame: {
      cardsEyebrow: "Data Explorer · dataset sheets",
      badge: "Generated from the catalogue · catalog.json",
      cardTitle: "Dataset sheet · ",
      noTheme: "No theme",
      noticeTitle: "Licence: to be verified",
      noticeText: "The licence for this dataset is not yet recorded in the catalogue. Before reusing or redistributing the data, check the terms of use with the original institutional source.",
      pendingTitle: "Downloads and licence",
      pendingText: "Downloadable files and verified licensing information will be available with I-12 (#14): unverified downloads are not published here.",
      source: "Source",
      coverage: "Coverage",
      status: "Status",
      published: "Published in Data Explorer",
      incubating: "Incubating",
      license: "Licence",
      licenseToVerify: "To be verified",
      updated: "Updated",
      datasetPage: "Dataset page",
      themePrefix: "Theme: ",
      listTitle: "Other datasets in the catalogue",
    },
    search: {
      placeholder: "Search projects, datasets, pages...",
      clear: "Clear search",
      close: "Close",
      groupProjects: "Projects & analyses",
      groupDatasets: "Catalogue datasets",
      groupPages: "Platform pages",
      hint: "Type at least 2 characters to search the {projects} project sheets, {datasets} published datasets and {pages} pages. Observatory sources arrive with the unified index (U-07).",
      noResults: "No results found for",
      noResultsHint: "Try a topic (rifiuti, energia, sanita) or a slug (ispra-emissioni-ghg).",
      status: "Results found: {n} (projects {projects}, datasets {datasets}, pages {pages})",
      linkProjects: "Projects",
      linkCatalog: "Dataset catalogue",
    },
    table: {
      rowsAll: "Select all rows",
      rowOne: "Select row",
      scrollCode: "Scrollable code block",
      scrollTable: "Scrollable table",
    },
  },
};

/**
 * Indicazione dei collegamenti che, da una pagina non italiana, portano a un
 * contenuto in italiano (D-G): « · IT» visibile con lo stile già usato per
 * «· in arrivo» (`dcl-pending-label`), più il testo per gli screen reader
 * (`dcl-sr-only`). In italiano non serve: stringa vuota.
 */
export function italianMarker(locale) {
  if (normalizeLocale(locale) === "it") return "";
  const d = STRINGS[normalizeLocale(locale)];
  return ` <span class="dcl-pending-label" aria-hidden="true">· ${d.lang.itShort}</span><span class="dcl-sr-only"> ${d.lang.inItalian}</span>`;
}

/** Dizionario di una lingua (italiano se la lingua non è supportata). */
export function dict(locale) {
  return STRINGS[normalizeLocale(locale)];
}

/** Valore per chiave puntata (`"text.skipLink"`); chiave mancante = errore. */
export function t(locale, key) {
  const value = key.split(".").reduce((node, k) => (node === null || node === undefined ? undefined : node[k]), dict(locale));
  if (value === undefined) throw new Error(`i18n: chiave mancante "${key}" (${locale})`);
  return value;
}

/** Elenco piatto delle chiavi di un ramo, per il controllo di parità. */
export function flatKeys(node, prefix = "") {
  return Object.entries(node).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? flatKeys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}
