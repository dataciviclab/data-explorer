/**
 * viz-text.js — testi dei riquadri di Visualizzazioni (`viz-hub.js`), nelle due
 * lingue. Modulo a parte perché servono sia al build sia nel browser.
 */
const SPLIT = { it: "Bolzano e Trento sommate in Trentino-Alto Adige.", en: "Bolzano and Trento summed into Trentino-Alto Adige." };

export const VIZ_TEXT = {
  it: {
    realBadge: "Dati reali dalle pipeline DataCivicLab", updated: "Aggiornato", partial: "Dati parziali", updatedShort: "Agg.",
    source: "Fonte", licence: "Licenza", licencePending: "non dichiarata", licenceDeclared: "dichiarata, non verificata", unit: "Unità", textAlternative: "Alternativa testuale",
    chart: "Grafico", map: "Mappa", table: "Tabella equivalente", viewsOf: "Grafico o tabella equivalente", mapOrTable: "Vista mappa o tabella equivalente",
    choose: "Seleziona indicatore regionale", reference: "Riferimento", coverage: "Copertura", regions: "regioni", regShort: "reg.",
    inspectorHint: "Passa il cursore, fai clic o usa Tab su una regione per codice ISTAT, valore, unità, periodo e fonte.",
    exact: "Esatto:", noData: "Dato non disponibile",
    legend: (n) => `Legenda (${n} classi quantili)`,
    max: "Valore massimo", min: "Valore minimo", covered: "Regioni coperte",
    colRegion: "Regione", colValue: "Valore", colClass: "Classe / stato", colYear: "Anno",
    mapLabel: (label, year, source) => `Mappa coropleta delle 20 regioni italiane per ${label} (${year}, fonte ${source})`,
    partialTitle: "Copertura parziale",
    regionalAlt: (label, year, unit, source, k, n, max, min) => `Coropleta regionale per «${label}» (${year}, ${unit}, fonte ${source}): ${k} regioni coperte su ${n}. Valore massimo: ${max}; valore minimo: ${min}.`,
    method: "Fonte e metodo", originalSource: "Fonte originale", pipeline: "Pipeline DataCivicLab", dataLicence: "Licenza dati",
    periodRun: "Riferimento dati / Aggiornamento", geometry: "Geometria", methodNote: "Nota metodologica",
    geometryText: "ISTAT, confini amministrativi al 1° gennaio 2026, semplificati per questa vista · CC BY 4.0",
    indicators: {
      farmaceutica: { label: "Spesa farmaceutica convenzionata SSN", subtitle: (y) => `Valori assoluti, non pro capite · anno di riferimento ${y}`, unit: "euro (valore assoluto, non pro capite)", shortUnit: "€", source: "AIFA, dati open", url: "https://www.aifa.gov.it/open-data", coverage: `20 regioni; ${SPLIT.it}`, note: "Valori assoluti, non pro capite e non normalizzati sulla popolazione: le regioni più popolose tendono ad avere i valori più alti." },
      irpef: { label: "Reddito medio IRPEF", subtitle: (y) => `Reddito imponibile medio per contribuente · anno di imposta ${y}`, unit: "euro per contribuente", shortUnit: "€", source: "MEF, Dipartimento delle Finanze", url: null, coverage: `20 regioni; ${SPLIT.it}`, note: "Reddito imponibile totale diviso per il numero di contribuenti: non è il reddito disponibile e non tiene conto del costo della vita né della distribuzione interna." },
      differenziata: { label: "Raccolta differenziata", subtitle: (y) => `Quota dei rifiuti urbani raccolti in modo differenziato · anno di riferimento ${y}`, unit: "% dei rifiuti urbani", shortUnit: "%", source: "ISPRA", url: "https://www.isprambiente.gov.it/it/dati/dati-sui-rifiuti-urbani", coverage: "20 regioni.", note: "Rapporto tra i totali regionali di raccolta differenziata e di rifiuti urbani, non media dei comuni. I dati 2024 sono preliminari e potrebbero essere rivisti da ISPRA." },
      gini: { label: "Disuguaglianza dei redditi (indice di Gini)", subtitle: (y) => `Reddito netto con fitti imputati · anno di riferimento ${y}`, unit: "indice da 0 (uguaglianza) a 1", shortUnit: "indice", source: "ISTAT", url: null, coverage: "19 regioni su 20; Trentino-Alto Adige senza dato.", partial: "Il Trentino-Alto Adige è senza dato: la fonte pubblica le due Province autonome separate, e due indici di Gini non si sommano.", note: "Stima da indagine campionaria: piccole differenze tra regioni possono non essere significative." },
      lea: { label: "Costo dei Livelli Essenziali di Assistenza (LEA)", subtitle: (y) => `Valori assoluti, non pro capite · anno di riferimento ${y}`, unit: "euro (valore assoluto, non pro capite)", shortUnit: "€", source: "BDAP RGS MEF, Modello LEA", url: "https://bdap-opendata.rgs.mef.gov.it/", coverage: `20 regioni; ${SPLIT.it}`, note: "Valori assoluti, non pro capite: consolidato regionale dei livelli essenziali di assistenza, lo stesso della pagina del dataset. I dati 2024 sono preliminari." },
    },
    sectors: { trasporti: ["Trasporti", "Trasporti"], industrie_energetiche: ["Ind. energetiche", "Ind. energ."], residenziale_e_servizi: ["Residenziale/serv.", "Resid./serv."], industrie_manifatturiere: ["Manifattura", "Manifattura"], totale: ["Totale energetico", "Totale"] },
    sectorLong: { trasporti: "Trasporti", industrie_energetiche: "Industrie energetiche", residenziale_e_servizi: "Residenziale e servizi", industrie_manifatturiere: "Industrie manifatturiere" },
    seriesAlt: (s, a, va, b, vb) => `${s}: da ${va} milioni di tonnellate di CO₂ equivalente nel ${a} a ${vb} nel ${b}.`,
  },
  en: {
    realBadge: "Real data from DataCivicLab pipelines", updated: "Updated", partial: "Partial data", updatedShort: "Upd.",
    source: "Source", licence: "Licence", licencePending: "not declared", licenceDeclared: "declared, not verified", unit: "Unit", textAlternative: "Text alternative",
    chart: "Chart", map: "Map", table: "Equivalent table", viewsOf: "Chart or equivalent table", mapOrTable: "Map or equivalent table view",
    choose: "Select regional indicator", reference: "Period", coverage: "Coverage", regions: "regions", regShort: "reg.",
    inspectorHint: "Hover, click, or Tab onto any region for ISTAT code, value, unit, period, and source.",
    exact: "Exact:", noData: "Data not available",
    legend: (n) => `Legend (${n} quantile classes)`,
    max: "Highest value", min: "Lowest value", covered: "Covered regions",
    colRegion: "Region", colValue: "Value", colClass: "Class / status", colYear: "Year",
    mapLabel: (label, year, source) => `Choropleth map of the 20 Italian regions for ${label} (${year}, source ${source})`,
    partialTitle: "Partial coverage",
    regionalAlt: (label, year, unit, source, k, n, max, min) => `Regional choropleth for “${label}” (${year}, ${unit}, source ${source}): ${k} of ${n} regions covered. Highest value: ${max}; lowest value: ${min}.`,
    method: "Source & method", originalSource: "Original source", pipeline: "DataCivicLab pipeline", dataLicence: "Data licence",
    periodRun: "Data period / Update", geometry: "Geometry", methodNote: "Methodological note",
    geometryText: "ISTAT, administrative boundaries as of 1 January 2026, simplified for this view · CC BY 4.0",
    indicators: {
      farmaceutica: { label: "SSN pharmaceutical spending (convenzionata)", subtitle: (y) => `Absolute values, not per capita · reference year ${y}`, unit: "euros (absolute value, not per capita)", shortUnit: "€", source: "AIFA, dati open", url: "https://www.aifa.gov.it/open-data", coverage: `20 regions; ${SPLIT.en}`, note: "Absolute values, not per capita and not normalised by population: more populous regions tend to have the highest values." },
      irpef: { label: "Average IRPEF income", subtitle: (y) => `Average taxable income per taxpayer · tax year ${y}`, unit: "euros per taxpayer", shortUnit: "€", source: "MEF, Department of Finance", url: null, coverage: `20 regions; ${SPLIT.en}`, note: "Total taxable income divided by the number of taxpayers: it is not disposable income and does not account for the cost of living or internal distribution." },
      differenziata: { label: "Separate waste collection", subtitle: (y) => `Share of municipal waste collected separately · reference year ${y}`, unit: "% of municipal waste", shortUnit: "%", source: "ISPRA", url: "https://www.isprambiente.gov.it/it/dati/dati-sui-rifiuti-urbani", coverage: "20 regions.", note: "Ratio between the regional totals of separately collected waste and of municipal waste, not an average of municipalities. 2024 data are preliminary and may be revised by ISPRA." },
      gini: { label: "Income inequality (Gini index)", subtitle: (y) => `Net income with imputed rents · reference year ${y}`, unit: "index from 0 (equality) to 1", shortUnit: "index", source: "ISTAT", url: null, coverage: "19 of 20 regions; no data for Trentino-Alto Adige.", partial: "Trentino-Alto Adige has no data: the source publishes the two autonomous provinces separately, and two Gini indices cannot be added.", note: "Sample survey estimate: small differences between regions may not be significant." },
      lea: { label: "Essential Levels of Care (LEA) cost", subtitle: (y) => `Absolute values, not per capita · reference year ${y}`, unit: "euros (absolute value, not per capita)", shortUnit: "€", source: "BDAP RGS MEF, LEA model", url: "https://bdap-opendata.rgs.mef.gov.it/", coverage: `20 regions; ${SPLIT.en}`, note: "Absolute values, not per capita: regional consolidated accounts for essential levels of care, the same as on the dataset page. 2024 data are preliminary." },
    },
    sectors: { trasporti: ["Transport", "Transport"], industrie_energetiche: ["Energy ind.", "Energy ind."], residenziale_e_servizi: ["Residential/serv.", "Resid./serv."], industrie_manifatturiere: ["Manufacturing", "Manufact."], totale: ["Energy total", "Total"] },
    sectorLong: { trasporti: "Transport", industrie_energetiche: "Energy industries", residenziale_e_servizi: "Residential & services", industrie_manifatturiere: "Manufacturing" },
    seriesAlt: (s, a, va, b, vb) => `${s}: from ${va} million tonnes of CO₂ equivalent in ${a} to ${vb} in ${b}.`,
  },
};
