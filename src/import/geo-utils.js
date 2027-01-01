/**
 * geo-utils.js — Utility condivise per mappe coropletiche TopoJSON.
 *
 * Centralizza il boilerplate di normalizzazione nomi regione,
 * caricamento TopoJSON e costruzione lookup per Plot.geo.
 *
 * Uso in una pagina OF:
 *   import { normalizzaReg, loadItalianRegions, buildRegLookup } from "../import/geo-utils.js";
 *
 * Contratto regioni ISTAT:
 *   Il TopoJSON in src/data/regioni.topojson segue la nomenclatura ISTAT
 *   (DEN_REG). I dataset possono avere nomi regione leggermente diversi
 *   (maiuscole/minuscole, trattini, slash, P.A. Trentino separato).
 */

/**
 * Normalizza un nome regione per match con TopoJSON ISTAT.
 * Istituzioni diverse (ISPRA, MEF, ISTAT) usano varianti:
 *   "Valle d'Aosta" → "VALLE-D'AOSTA/VALLÉE-D'AOSTE"
 *   "P.A. Bolzano" → "TRENTINO-ALTO-ADIGE/SÜDTIROL"
 *   "Emilia-Romagna" → "EMILIA-ROMAGNA" (identico, solo uppercase)
 */
export function normalizzaReg(nome) {
  return nome
    .toUpperCase()
    .replace(/ \/ /g, "/")
    .replace(/ /g, "-");
}

/**
 * Riconosce una riga di provincia autonoma del Trentino-Alto Adige.
 *
 * Le fonti la scrivono in almeno tre modi, e tutti normalizzano in modo
 * diverso con `normalizzaReg`:
 *   "Trentino Alto Adige (P.A. Bolzano)"        → …-(P.A.-BOLZANO)
 *   "Trentino Alto Adige(P.A.Bolzano)"          → …(P.A.BOLZANO)
 *   "Trentino Alto Adige (Prov. Aut. Bolzano)"  → …-(PROV.-AUT.-BOLZANO)
 *   "P. A. BOLZANO" (BDAP)                      → P.-A.-BOLZANO
 *
 * Quindi non si può confrontare la stringa normalizzata: si cercano i nomi
 * delle due province. Da usare quando le P.A. vanno fuse nella regione ISTAT
 * (`buildRegLookupWithTrentino`) o escluse.
 *
 * Nota: "TRENTINO" non contiene "TRENTO" (T-R-E-N-T-I-N-O), quindi una riga
 * "Trentino Alto Adige" senza provincia non viene riconosciuta — ed è corretto.
 *
 * @param {string} nome — etichetta regione come arriva dalla fonte
 * @returns {boolean}
 */
export function isTrentinoPA(nome) {
  if (!nome) return false;
  const n = normalizzaReg(String(nome));
  return n.includes("BOLZANO") || n.includes("TRENTO");
}

/**
 * Mappa di fallback per regioni con nomi non standard nei dataset.
 * I dataset spesso usano "VALLE-DAOSTA" senza apostrofo, o
 * "TRENTINO-ALTO-ADIGE" senza lo slash "/SÜDTIROL".
 * Questa mappa allinea i nomi dataset al TopoJSON ISTAT.
 */
export const REG_FALLBACKS = {
  "VALLE-DAOSTA": "VALLE-D'AOSTA/VALLÉE-D'AOSTE",
  "VALLE-D'AOSTA": "VALLE-D'AOSTA/VALLÉE-D'AOSTE",
  "TRENTINO-ALTO-ADIGE": "TRENTINO-ALTO-ADIGE/SÜDTIROL",
  // BDAP usa abbreviazioni (F.-V. GIULIA, P. A. BOLZANO/TRENTO)
  "F.-V. GIULIA": "FRIULI-VENEZIA-GIULIA",
  "P. A. BOLZANO": "TRENTINO-ALTO-ADIGE/SÜDTIROL",
  "P. A. TRENTO": "TRENTINO-ALTO-ADIGE/SÜDTIROL",
};

/**
 * Prepara feature GeoJSON + confini da regioni.topojson.
 * NON usa FileAttachment internamente (non disponibile in moduli JS).
 * Il dato TopoJSON va caricato nella pagina con FileAttachment e passato qui.
 *
 * @param {Object} regTopo — Parsed TopoJSON da FileAttachment("...regioni.topojson").json()
 * @returns {{ regioniGeo: GeoJSON.FeatureCollection, confiniReg: GeoJSON.LineString }}
 *
 * @example
 * // Nella pagina .md:
 * import { loadItalianRegions } from "../import/geo-utils.js";
 * const regTopo = await FileAttachment("../data/regioni.topojson").json();
 * const { regioniGeo, confiniReg } = await loadItalianRegions(regTopo);
 */
export async function loadItalianRegions(regTopo) {
  const { feature, mesh } = await import("npm:topojson-client");
  return {
    regioniGeo: feature(regTopo, regTopo.objects.regioni),
    confiniReg: mesh(regTopo, regTopo.objects.regioni, (a, b) => a !== b),
  };
}

/**
 * Prepara feature GeoJSON + confini da province.topojson (ISTAT UTS).
 *
 * Stessa forma di `loadItalianRegions`: il chiamante passa il TopoJSON già
 * letto, il modulo non usa FileAttachment.
 */
export async function loadItalianProvinces(provTopo) {
  const { feature, mesh } = await import("npm:topojson-client");
  return {
    provinceGeo: feature(provTopo, provTopo.objects.provinces),
    confiniProv: mesh(provTopo, provTopo.objects.provinces, (a, b) => a !== b),
  };
}

/** Nome provincia normalizzato per il join di fallback (nome → area). */
export function normalizzaProvincia(nome) {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

// Varianti diffuse nei mart che non coincidono con il nome ISTAT.
const PROVINCE_ALIASES = {
  "REGGIO EMILIA": "REGGIO NELL EMILIA",
  "REGGIO DI CALABRIA": "REGGIO CALABRIA",
  BOLZANO: "BOLZANO BOZEN",
  BOZEN: "BOLZANO BOZEN",
  AOSTA: "VALLE D AOSTA VALLEE D AOSTE",
  "VALLE D AOSTA": "VALLE D AOSTA VALLEE D AOSTE",
};

/**
 * Indice delle province per codice e nome: `prov_acr` (sigla), codice ISTAT
 * a 3 cifre e nome normalizzato. Le geometrie possono essere feature o
 * proprietà (TopoJSON/FeatureCollection); le province con più poligoni
 * condividono gli stessi indici.
 */
export function indiceProvince(geometrie) {
  const byAcr = new Map();
  const byCode = new Map();
  const byName = new Map();
  for (const g of geometrie || []) {
    const p = g?.properties ?? g;
    if (!p) continue;
    if (p.prov_acr) byAcr.set(String(p.prov_acr).trim().toUpperCase(), p);
    if (p.prov_istat_code != null) byCode.set(String(p.prov_istat_code).trim().padStart(3, "0"), p);
    if (p.prov_name) byName.set(normalizzaProvincia(p.prov_name), p);
  }
  return { byAcr, byCode, byName };
}

/** Righe/provincia risolta dall'indice, o `null` se non riconosciuta. */
export function trovaProvincia(indice, valore) {
  const raw = String(valore ?? "").trim();
  if (!raw) return null;
  const acr = raw.toUpperCase();
  if (indice.byAcr.has(acr)) return indice.byAcr.get(acr);
  if (/^\d{1,3}$/.test(raw)) {
    const code = raw.padStart(3, "0");
    if (indice.byCode.has(code)) return indice.byCode.get(code);
  }
  let nome = normalizzaProvincia(raw);
  nome = PROVINCE_ALIASES[nome] ?? nome;
  if (indice.byName.has(nome)) return indice.byName.get(nome);
  // Nomi composti con sottotitolo (es. Valle d'Aosta/Vallée d'Aoste): un solo
  // nome che inizia con quello cercato, o viceversa, senza ambiguità.
  const candidates = [...indice.byName.entries()]
    .filter(([key]) => key.startsWith(`${nome} `) || nome.startsWith(`${key} `))
    .map(([, p]) => p);
  return candidates.length === 1 ? candidates[0] : null;
}

/** Chiave stabile di una provincia (codice ISTAT), per deduplicare i poligoni. */
export function chiaveProvince(properties) {
  return String(properties?.prov_istat_code ?? properties?.prov_acr ?? properties?.prov_name ?? "").trim();
}

/**
 * Tokenizza un nome regione per fuzzy matching: toglie punti, slash,
 * apostrofi e parole comuni, restituisce un set di token significativi.
 *
 * @param {string} nome — Nome regione (es. "F.-V. GIULIA")
 * @returns {string[]} Token significativi (es. ["F", "V", "GIULIA"])
 */
function tokenizeReg(nome) {
  return nome
    .toUpperCase()
    .replace(/[.\/']/g, " ")
    .replace(/-/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

/** Parole troppo generiche per il matching. */
const STOP_WORDS = new Set([
  "ALTO", "ALTA", "ALTI", "BASSO", "BASSA",
  "DELL", "DELLA", "DELLE", "DEGLI", "DEL", "DEI",
  "SÜDTIROL", "VALLÉE",
  "PROVINCIA", "AUTONOMA", "PROV",
]);

/**
 * Costruisce una lookup table regione→valore, normalizzando i nomi,
 * applicando fallback per nomi non standard e fuzzy matching opzionale.
 *
 * @param {Array} data — Array di oggetti con campo regione e campo valore
 * @param {string} keyField — Nome del campo "regione" (default: "regione")
 * @param {string} valueField — Nome del campo valore
 * @param {Function} [transformValue] — Trasformazione opzionale del valore
 * @param {Object} [extraFallbacks] — Fallback aggiuntivi oltre a REG_FALLBACKS
 * @param {string[]} [topoKeys] — Se fornito, attiva il terzo passaggio fuzzy:
 *        cerca per token comune tra chiavi dataset e nomi TopoJSON non matchati.
 * @returns {Map<string, any>} lookup table
 *
 * @example
 * // Con fuzzy matching:
 * const topoNomi = regioniGeo.features.map(d => d.properties.DEN_REG);
 * const lookup = buildRegLookup(data, "regione", "valore", null, {}, topoNomi);
 */
export function buildRegLookup(
  data,
  keyField = "regione",
  valueField,
  transformValue,
  extraFallbacks = {},
  topoKeys = null,
) {
  const allFallbacks = { ...REG_FALLBACKS, ...extraFallbacks };
  const lookup = new Map();
  const hasTransform = typeof transformValue === "function";

  // Primo pass: build della lookup dai dati
  for (const d of data) {
    const key = normalizzaReg(d[keyField]);
    const val = hasTransform ? transformValue(d) : d[valueField];
    lookup.set(key, val);
  }

  // Secondo pass: applica fallback per nomi non standard
  for (const [short, full] of Object.entries(allFallbacks)) {
    const shortKey = normalizzaReg(short);
    const fullKey = normalizzaReg(full);
    if (lookup.has(shortKey) && !lookup.has(fullKey)) {
      lookup.set(fullKey, lookup.get(shortKey));
    }
    if (lookup.has(fullKey) && !lookup.has(shortKey)) {
      lookup.set(shortKey, lookup.get(fullKey));
    }
  }

  // Terzo pass (opzionale): fuzzy matching per topoKeys ancora senza valore
  if (topoKeys && topoKeys.length > 0) {
    // Costruisce un indice tokens→chiavi dataset
    const tokenIndex = new Map(); // token → [dataKey, ...]
    for (const dataKey of lookup.keys()) {
      for (const token of tokenizeReg(dataKey)) {
        if (!tokenIndex.has(token)) tokenIndex.set(token, []);
        tokenIndex.get(token).push(dataKey);
      }
    }

    for (const topoName of topoKeys) {
      const topoKey = normalizzaReg(topoName);
      if (lookup.has(topoKey)) continue; // già matchato

      // Cerca token comuni tra topoName e le chiavi dataset
      const topoTokens = tokenizeReg(topoName);
      const candidates = new Set();
      for (const token of topoTokens) {
        const matches = tokenIndex.get(token) || [];
        for (const dk of matches) candidates.add(dk);
      }

      if (candidates.size === 1) {
        // Match univoco: assegna il valore
        const [dataKey] = candidates;
        lookup.set(topoKey, lookup.get(dataKey));
      }
      // Se 0 o più di 1 candidati, non si può determinare — skip
    }
  }

  return lookup;
}

/**
 * buildMapLookup — wrapper standard per mappe coropletiche.
 * Equivalente a buildRegLookup con topoKeys automatico da regioniGeo.
 * Elimina il boilerplate: normalizzaReg, features.map, topoKeys manuale.
 *
 * @param {Array} data — dati con campo regione
 * @param {Object} regioniGeo — GeoJSON FeatureCollection (da loadItalianRegions)
 * @param {string} [keyField="regione"] — campo regione nei dati
 * @param {string} [valueField] — campo valore
 * @param {Function} [transformValue] — trasformazione opzionale del valore
 * @param {Object} [extraFallbacks] — fallback aggiuntivi oltre a REG_FALLBACKS
 * @returns {Map<string, any>}
 *
 * @example
 * const { regioniGeo } = await loadItalianRegions(regTopo);
 * const lookup = buildMapLookup(data, regioniGeo, "regione", "valore");
 * // poi: Plot.geo(regioniGeo, { fill: d => lookup.get(normalizzaReg(d.properties.DEN_REG)) })
 */
export function buildMapLookup(
  data,
  regioniGeo,
  keyField = "regione",
  valueField,
  transformValue,
  extraFallbacks = {},
) {
  const topoKeys = regioniGeo.features.map((d) => d.properties.DEN_REG);
  return buildRegLookup(data, keyField, valueField, transformValue, extraFallbacks, topoKeys);
}

/**
 * Helper per costruire un lookup quando le P.A. Trentino sono separate
 * e vanno unificate. Pattern usato in irpef-comunale.md.
 *
 * @param {Array} data
 * @param {string} keyField — campo regione
 * @param {Function} aggregateFn — funzione che somma/aggrega i valori per Trentino
 *        Es: items => items.reduce((s, d) => s + d.reddito_imponibile_eur, 0)
 * @param {string} [trentinoKey] — Nome del Trentino unificato (default: "P.A.")
 * @returns {Map<string, any>}
 */
export function buildRegLookupWithTrentino(
  data,
  keyField = "regione",
  aggregateFn,
  trentinoKey = "P.A.",
) {
  // `trentinoKey` resta per compatibilità: alcune fonti (ISTAT Gini) usano
  // un prefisso tipo "Provincia Autonoma", che non contiene il nome della
  // provincia. `isTrentinoPA` copre invece le grafie con Bolzano/Trento.
  const isPA = (label) =>
    isTrentinoPA(label) ||
    (!!trentinoKey && normalizzaReg(String(label ?? "")).includes(normalizzaReg(trentinoKey)));

  const lookup = buildRegLookup(
    data.filter((d) => !isPA(d[keyField])),
    keyField,
    null,
    aggregateFn ? (d) => aggregateFn([d]) : null,
  );

  // Trova e aggrega le P.A. Trentino
  const trentinoItems = data.filter((d) => isPA(d[keyField]));

  if (trentinoItems.length > 0 && aggregateFn) {
    const trentinoVal = aggregateFn(trentinoItems);
    const trentKey = normalizzaReg("Trentino-Alto Adige");
    lookup.set(trentKey, trentinoVal);
    lookup.set(normalizzaReg("TRENTINO-ALTO-ADIGE/SÜDTIROL"), trentinoVal);
  }

  return lookup;
}
