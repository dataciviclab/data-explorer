/**
 * geometrie.js — registro unico delle geometrie usate dalle mappe.
 *
 * Una voce per ogni file di confini in `src/data/`: fonte, edizione, scala,
 * avviso obbligatorio, condizioni d'uso, stato della ridistribuzione. La
 * pagina dichiara l'id della geometria che carica e il blocco mostra l'avviso
 * di quella voce: decide la provenienza, mai il livello territoriale. Un id
 * senza voce fa fallire i test (`tests/geometrie-check.mjs`) e nel sito quella
 * mappa non viene disegnata: nessuna attribuzione predefinita.
 *
 * Il quadro completo per chi riusa i file è in `NOTICE.md`.
 */

const EUROGEOGRAPHICS = {
  it: "© EuroGeographics per i limiti amministrativi",
  en: "© EuroGeographics for the administrative boundaries",
};

export const GEOMETRIE = {
  "gisco-nuts3-2021-60m": {
    file: "nuts3-2021-60M.geojson",
    fonte: "Eurostat/GISCO",
    edizione: "NUTS 2021",
    scala: "1:60M",
    semplificata: true,
    avviso: EUROGEOGRAPHICS,
    soloNonCommerciale: true,
    condizioni: "https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units",
    ridistribuzione: "da chiarire",
  },
  "istat-regioni-2026": {
    file: "regioni.topojson",
    fonte: "ISTAT",
    edizione: "1° gennaio 2026",
    scala: null, // versione generalizzata; scala non registrata
    semplificata: false, // nessuna semplificazione aggiunta da noi
    avviso: null,
    soloNonCommerciale: false,
    condizioni: "https://www.istat.it/note-legali/",
    ridistribuzione: "CC BY 4.0",
  },
  "istat-province-2026": {
    file: "province.topojson",
    fonte: "ISTAT",
    edizione: "1° gennaio 2026",
    scala: null, // versione generalizzata, semplificata per il web
    semplificata: true, // semplificazione aggiunta da noi (mapshaper, 30%)
    avviso: null,
    soloNonCommerciale: false,
    condizioni: "https://www.istat.it/note-legali/",
    ridistribuzione: "CC BY 4.0",
  },
  // Mappa della home, che carica il file da sé (nome = id): qui solo lo stato.
  // Il file cita ISTAT e GISCO insieme, ma l'origine non è dimostrata: nessuna
  // attribuzione finché non viene ricostruita.
  "italy-regions": {
    file: null,
    fonte: null,
    edizione: null,
    scala: null,
    semplificata: null,
    avviso: null,
    soloNonCommerciale: null,
    condizioni: null,
    ridistribuzione: "da chiarire",
  },
};

/** Voce del registro, o `null` se l'id manca o non è registrato. */
export function geometria(id) {
  return Object.hasOwn(GEOMETRIE, id ?? "") ? GEOMETRIE[id] : null;
}

/** Avviso da mostrare sotto la mappa, o `""` se la geometria non lo richiede. */
export function avvisoGeometria(id, locale = "it") {
  const avviso = geometria(id)?.avviso;
  return avviso ? avviso[locale] ?? avviso.it : "";
}

const CONFINI = {
  it: {
    label: "Confini della mappa",
    scala: (s) => `scala ${s}`,
    semplificata: "geometria semplificata",
    uso: "Uso non commerciale",
    condizioni: "condizioni",
  },
  en: {
    label: "Map boundaries",
    scala: (s) => `${s} scale`,
    semplificata: "simplified geometry",
    uso: "Non-commercial use",
    condizioni: "terms",
  },
};

/**
 * Voci «Confini della mappa» per la sezione Provenienza della scheda: una per
 * ogni geometria con avviso obbligatorio fra quelle caricate dalla pagina.
 *
 * @param {Object} ids — id per livello, es. `{ nuts3: "gisco-nuts3-2021-60m" }`
 */
export function confiniMappa(ids, locale, html) {
  const T = CONFINI[locale] ?? CONFINI.it;
  return [...new Set(Object.values(ids || {}))]
    .map((id) => ({ g: geometria(id), avviso: avvisoGeometria(id, locale) }))
    .filter(({ avviso }) => avviso)
    .map(({ g, avviso }) => {
      const origine = [g.fonte, g.edizione, g.scala && T.scala(g.scala), g.semplificata && T.semplificata].filter(Boolean).join(", ");
      return html`<li><strong>${T.label}</strong>: ${origine}. ${avviso}.${g.soloNonCommerciale ? html` ${T.uso}: <a href="${g.condizioni}">${T.condizioni}</a>` : ""}</li>`;
    });
}

/**
 * Dicitura dei confini per la pagina unificata, dove la geometria non richiede
 * un avviso (testo approvato il 23/12/2026). La versione generalizzata
 * dell'ISTAT è già semplificata alla fonte; `semplificata` nel registro dice
 * solo se l'abbiamo semplificata noi.
 */
const DICITURE = {
  "istat-regioni-2026": {
    it: "Confini: ISTAT, 1° gennaio 2026, geometria semplificata",
    en: "Boundaries: ISTAT, 1 January 2026, simplified geometry",
  },
  "istat-province-2026": {
    it: "Confini: ISTAT, 1° gennaio 2026, geometria semplificata",
    en: "Boundaries: ISTAT, 1 January 2026, simplified geometry",
  },
};

export function dicituraConfini(id, locale = "it") {
  return Object.hasOwn(DICITURE, id ?? "") ? DICITURE[id][locale] ?? DICITURE[id].it : "";
}
