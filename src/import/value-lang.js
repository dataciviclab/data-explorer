/**
 * value-lang.js — lingua di fonte e licenza dichiarate dalle schede.
 */
/**
 * Lingua effettiva di fonte e licenza delle schede pubblicate (FU-U05-LANG-ENTE),
 * per slug DI. Il registro non la dichiara e il suo contratto non cambia: qui
 * si registra per ogni scheda: "it" o "en" = lingua prevalente del valore; null =
 * identificatore tecnico senza lingua (es. codice di licenza). La licenza si
 * registra solo se la scheda la dichiara.
 * Una scheda senza voce fa fallire i test: nessuna lingua predefinita silenziosa.
 */
export const VALUE_LANG = {
  eurostat_crime_nuts3: { source: "en", license: "en" },
  anac_bandi_gara: { source: "it", license: null },
  bdap_entrate_stato: { source: "it" },
  istat_pil_territoriale: { source: "it", license: null },
  ade_cinque_per_mille: { source: "it" },
};

/**
 * Porzioni in un'altra lingua dentro un valore, per slug DI e campo:
 * `[testo, lingua]`. I test verificano che la porzione sia davvero nel valore.
 */
export const VALUE_PARTS = {
  eurostat_crime_nuts3: { license: [["Decisione 2011/833/UE", "it"]] },
};
