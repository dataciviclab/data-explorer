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
      labOps: "Strumenti tecnici del laboratorio",
      label: { planned: "· in arrivo", unavailable: "· non disponibile" },
      external: "· strumento esterno",
      externalTab: "(si apre in una nuova scheda)",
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
      enPending: "English version of this page",
      enUnavailable: "English version not available for this page",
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
      closeNotice: "Chiudi l'avviso sulla licenza",
      cardTitle: "Scheda · ",
      noTheme: "Senza tema",
      // Avviso sulla licenza, per stato (LIC/R8): lo sceglie `licenceState` in
      // scripts/frames.mjs dal campo `license` di cards.json, unica fonte.
      licence: {
        declared: {
          title: "Licenza: dichiarata, non verificata",
          text: "La licenza indicata nella provenienza è dichiarata nei metadati della scheda ma non è ancora verificata. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
          value: "dichiarata, non verificata",
        },
        // Dashboard il cui dataset ha una scheda con licenza: `cardLink` diventa il link alla scheda.
        declaredInCard: {
          title: "Licenza: dichiarata, non verificata",
          cardLink: "La scheda di questo dataset",
          text: "La scheda di questo dataset dichiara la licenza {license}, non ancora verificata. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
          value: "dichiarata, non verificata",
        },
        notDeclared: {
          title: "Licenza: non dichiarata",
          text: "I metadati di questa scheda non dichiarano una licenza. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
          value: "non dichiarata",
        },
        unregistered: {
          title: "Licenza: non dichiarata",
          text: "La licenza di questo dataset non è registrata nel catalogo. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.",
          value: "non dichiarata",
        },
      },
      pendingTitle: "Download e licenza",
      pendingText: "Al momento non sono disponibili file scaricabili né una licenza verificata per questo dataset. Pubblichiamo solo download verificati.",
      source: "Fonte",
      coverage: "Copertura",
      status: "Stato",
      published: "Pubblicato in Explorer",
      incubating: "In incubazione",
      license: "Licenza",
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
      hint: "Digita almeno 2 caratteri per cercare tra le {projects} schede progetto, i {datasets} dataset pubblicati e le {pages} pagine.",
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
      labOps: "The Lab's technical tools",
      label: { planned: "· coming soon", unavailable: "· not available" },
      external: "· external tool",
      externalTab: "(opens in a new tab)",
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
      enPending: "English version of this page",
      enUnavailable: "English version not available for this page",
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
      closeNotice: "Dismiss the licence notice",
      cardTitle: "Dataset sheet · ",
      noTheme: "No theme",
      licence: {
        declared: {
          title: "Licence: declared, not verified",
          text: "The licence shown under provenance is declared in this sheet's metadata but has not been verified yet. Before reusing or redistributing the data, check the terms of use with the original institutional source.",
          value: "declared, not verified",
        },
        declaredInCard: {
          title: "Licence: declared, not verified",
          cardLink: "This dataset's sheet",
          text: "This dataset's sheet declares the licence {license}, which has not been verified yet. Before reusing or redistributing the data, check the terms of use with the original institutional source.",
          value: "declared, not verified",
        },
        notDeclared: {
          title: "Licence: not declared",
          text: "This sheet's metadata does not declare a licence. Before reusing or redistributing the data, check the terms of use with the original institutional source.",
          value: "not declared",
        },
        unregistered: {
          title: "Licence: not declared",
          text: "The licence for this dataset is not recorded in the catalogue. Before reusing or redistributing the data, check the terms of use with the original institutional source.",
          value: "not declared",
        },
      },
      pendingTitle: "Downloads and licence",
      pendingText: "Downloadable files and verified licensing information are not currently available for this dataset. We only publish verified downloads.",
      source: "Source",
      coverage: "Coverage",
      status: "Status",
      published: "Published in Data Explorer",
      incubating: "Incubating",
      license: "Licence",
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
      hint: "Type at least 2 characters to search the {projects} project sheets, {datasets} published datasets and {pages} pages.",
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

/**
 * Stato delle voci senza pagina (R-06, DECISIONS [PULIZIA-EDITORIALE-GABRI-2212]).
 * `planned` = funzione decisa e pianificata («in arrivo»); `unavailable` =
 * funzione non implementata con decisione ancora aperta («non disponibile»).
 * Unico punto: shell, Esplora e Documentazione leggono da qui.
 */
export const PENDING_STATE = {
  labOps: "unavailable",
  sqlQuery: "unavailable",
};

/**
 * Strumenti esterni al sito. Lab Ops è un'app pubblica separata: il
 * collegamento è pronto, ma finché `enabled` è `false` la voce resta «non
 * disponibile» (`PENDING_STATE`). Si accende dopo la conferma del maintainer.
 */
export const EXTERNAL_TOOLS = {
  labOps: { href: "https://dataciviclab-dashboard.streamlit.app/", enabled: false },
};

/** Etichetta visibile dello stato di una voce senza pagina («· in arrivo», «· non disponibile»). */
export function pendingLabelText(id, locale = "it") {
  if (!Object.hasOwn(PENDING_STATE, id)) throw new Error(`stato non dichiarato per la voce «${id}» (PENDING_STATE)`);
  return dict(locale).pending.label[PENDING_STATE[id]];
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
