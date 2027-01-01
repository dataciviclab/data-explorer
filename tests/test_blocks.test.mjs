/**
 * Test per src/import/blocks.js — parti pure (aggregazione dati mappa).
 *
 * Il renderer usa DOM/Plot e non è testabile qui; `aggregateMapRows` sì, ed è
 * il punto dove si perdono le due P.A. (Bolzano/Trento) se non si aggregano.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { aggregateMapRows, annoKpi, marginiBarre, troncaEtichetta } from "../src/import/blocks.js";

describe("aggregateMapRows()", () => {
  it("fonde le due P.A. Trentino in una regione", () => {
    const rows = aggregateMapRows([
      { region: "TRENTINO ALTO ADIGE (BOLZANO)", value: 5 },
      { region: "TRENTINO ALTO ADIGE (TRENTO)", value: 3 },
      { region: "LOMBARDIA", value: 10 },
    ]);
    assert.deepEqual(
      rows.sort((a, b) => a.region.localeCompare(b.region)),
      [
        { region: "LOMBARDIA", value: 10 },
        { region: "Trentino-Alto Adige", value: 8 },
      ]
    );
  });

  it("fonde Bolzano/Bozen e Trento (PIL)", () => {
    const rows = aggregateMapRows([
      { region: "Provincia Autonoma Bolzano/Bozen", value: 30.1 },
      { region: "Provincia Autonoma Trento", value: 29.2 },
    ]);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].region, "Trentino-Alto Adige");
    assert.ok(Math.abs(rows[0].value - 59.3) < 1e-9);
  });

  it("somma duplicati con nome normalizzato uguale", () => {
    const rows = aggregateMapRows([
      { region: "Emilia Romagna", value: 1 },
      { region: "Emilia-Romagna", value: 2 },
    ]);
    assert.deepEqual(rows, [{ region: "Emilia-Romagna", value: 3 }]);
  });

  it("scarta righe senza regione o valore e gestisce input vuoto", () => {
    assert.deepEqual(aggregateMapRows([]), []);
    assert.deepEqual(
      aggregateMapRows([{ region: null, value: 1 }, { region: "Lazio", value: null }]),
      []
    );
  });
});

describe("map lookup dopo l'aggregazione", () => {
  it("il Trentino aggregato risolve la feature TopoJSON", async () => {
    const { readFileSync } = await import("node:fs");
    const { buildMapLookup, normalizzaReg } = await import("../src/import/geo-utils.js");

    const topo = JSON.parse(readFileSync("src/data/regioni.topojson", "utf-8"));
    // buildMapLookup usa solo i nomi delle feature: niente topojson-client.
    const regioniGeo = {
      features: topo.objects.regioni.geometries.map((geometry) => ({
        properties: geometry.properties,
      })),
    };
    const rows = aggregateMapRows([
      { region: "Provincia Autonoma Bolzano/Bozen", value: 30.1 },
      { region: "Provincia Autonoma Trento", value: 29.2 },
    ]);
    const lookup = buildMapLookup(rows, regioniGeo, "region", "value");
    assert.ok(
      Math.abs(lookup.get(normalizzaReg("Trentino-Alto Adige/Südtirol")) - 59.3) < 1e-9
    );
  });
});

describe("join province", () => {
  it("risolve sigla, codice ISTAT e nome normalizzato", async () => {
    const { readFileSync } = await import("node:fs");
    const { indiceProvince, trovaProvincia } = await import("../src/import/geo-utils.js");
    const topo = JSON.parse(readFileSync("src/data/province.topojson", "utf-8"));
    const geometries = topo.objects.provinces.geometries;
    const indice = indiceProvince(geometries);
    assert.equal(geometries.length, 110);
    assert.equal(trovaProvincia(indice, "TO").prov_name, "Torino");
    assert.equal(trovaProvincia(indice, "to").prov_acr, "TO");
    assert.equal(trovaProvincia(indice, "001").prov_name, "Torino");
    assert.equal(trovaProvincia(indice, 1).prov_name, "Torino");
    assert.equal(trovaProvincia(indice, "Torino").prov_acr, "TO");
    // Nomi alternativi: Bolzano/Bozen, accenti, Valle d'Aosta con sottotitolo.
    assert.equal(trovaProvincia(indice, "Bolzano-Bozen").prov_acr, "BZ");
    assert.equal(trovaProvincia(indice, "Forlì-Cesena").prov_acr, "FC");
    assert.equal(trovaProvincia(indice, "Valle d'Aosta").prov_acr, "AO");
    assert.equal(trovaProvincia(indice, "Sud Sardegna"), null);
    assert.equal(trovaProvincia(indice, ""), null);
    assert.equal(trovaProvincia(indice, "Provincia inventata"), null);
  });
});

describe("marginiBarre()", () => {
  const lungo = "Arr. de Bruxelles-Capitale/Arr. Brussel-Hoofdstad";

  it("a 375px il nome lungo non si mangia il grafico", () => {
    // Regressione: con il calcolo proporzionale pieno, 49 caratteri chiedevano
    // 277px su 311 e alle barre restavano 30px.
    const { margine } = marginiBarre({ larghezza: 311, etichette: [lungo] });
    assert.ok(margine <= 311 * 0.4 + 0.001, `margine ${margine} oltre il 40%`);
  });

  it("lascia spazio a destra per il valore più lungo", () => {
    const { margine, margineDestro } = marginiBarre({
      larghezza: 311,
      etichette: ["Paris"],
      valori: ["20.148"],
    });
    // 42px misurati nel DOM per « 20.148» a 11px: il margine deve coprirli.
    assert.ok(margineDestro >= 42 + 6, `margine destro ${margineDestro}`);
    assert.ok(margine + margineDestro < 311, "grafico senza spazio");
  });

  it("a desktop torna il margine proporzionale, sotto il tetto di 280px", () => {
    const { margine } = marginiBarre({ larghezza: 832, etichette: [lungo] });
    assert.ok(Math.abs(margine - (12 + lungo.length * 5.4)) < 0.01, `margine ${margine}`);
    assert.ok(margine <= 280);
  });

  it("rispetta i margini espliciti del blocco", () => {
    const { margine, margineDestro } = marginiBarre({
      larghezza: 832,
      etichette: [lungo],
      valori: ["1"],
      marginLeft: 120,
      marginRight: 40,
    });
    assert.deepEqual([margine, margineDestro], [120, 40]);
  });
});

describe("troncaEtichetta()", () => {
  it("lascia intatte le etichette che entrano", () => {
    assert.equal(troncaEtichetta("Melilla", 20), "Melilla");
  });

  it("tronca con ellissi entro il numero di caratteri", () => {
    const troncata = troncaEtichetta("Arr. de Bruxelles-Capitale", 12);
    assert.equal(troncata.length, 12);
    assert.ok(troncata.endsWith("…"));
  });
});

describe("annoKpi()", () => {
  const serie = [{ x: 2022, y: 1 }, { x: 2023, y: 2 }];

  it("usa l'anno scelto se la serie lo contiene", () => {
    assert.deepEqual(annoKpi(serie, 2022), { anno: 2022, disallineato: false });
  });

  it("segnala l'anno diverso quando la serie è più corta", () => {
    // Serie ferma al 2023, classifica al 2025: senza segnale la card mostra
    // 2023 come se fosse l'anno selezionato.
    assert.deepEqual(annoKpi(serie, 2025), { anno: 2023, disallineato: true });
  });

  it("senza selettore usa l'ultimo anno disponibile", () => {
    assert.deepEqual(annoKpi(serie, null), { anno: 2023, disallineato: false });
  });

  it("serie vuota: niente anno inventato", () => {
    assert.deepEqual(annoKpi([], 2024), { anno: 2024, disallineato: false });
  });
});

describe("aggregateMapRows() con aggregazione dichiarata", () => {
  const rows = [
    { region: "Lazio", value: 10 },
    { region: "Lazio", value: 30 },
    { region: "Lazio", value: 20 },
  ];

  it("avg: media aritmetica dei valori della regione", () => {
    assert.deepEqual(aggregateMapRows(rows, "avg"), [{ region: "Lazio", value: 20 }]);
  });

  it("median: valore mediano (e media dei due centrali per n pari)", () => {
    assert.deepEqual(aggregateMapRows(rows, "median"), [{ region: "Lazio", value: 20 }]);
    assert.deepEqual(aggregateMapRows([{ region: "Lazio", value: 1 }, { region: "Lazio", value: 4 }], "median"), [{ region: "Lazio", value: 2.5 }]);
  });

  it("default: somma come prima (nessuna regressione)", () => {
    assert.deepEqual(aggregateMapRows(rows), [{ region: "Lazio", value: 60 }]);
  });
});
