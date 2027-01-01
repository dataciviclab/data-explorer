# NOTICE — materiali di terzi

La licenza MIT in [`LICENSE`](LICENSE) copre il **codice** di questo repository.
Non copre le geometrie di terzi elencate qui, che seguono le condizioni di chi
le pubblica. I dati dei dataset seguono la licenza indicata in ogni scheda.

| File | Fonte | Condizioni | Ridistribuzione |
|---|---|---|---|
| `src/data/nuts3-2021-60M.geojson` | Eurostat/GISCO, NUTS 2021, livello 3, scala 1:60M. Derivato: 1.502 unità su 1.514, coordinate arrotondate a 3 decimali, proprietà ridotte a `id` e `na` | [Condizioni GISCO](https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units), consultate il 22/12/2026: solo uso non commerciale, con l'avviso qui sotto | **Non ancora chiarita** |
| `src/data/regioni.topojson` | ISTAT, confini delle unità amministrative a fini statistici al 1° gennaio 2026, versione generalizzata. Derivato: riproiettato in WGS84 e convertito in TopoJSON | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it), secondo le [note legali ISTAT](https://www.istat.it/note-legali/) | Consentita con attribuzione e indicazione delle modifiche |
| `src/data/province.topojson` | ISTAT, confini delle unità amministrative a fini statistici al 1° gennaio 2026, versione generalizzata (unità territoriali sovracomunali). Derivato: riproiettato in WGS84, proprietà normalizzate, semplificazione mapshaper 30% e conversione in TopoJSON | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.it), secondo le [note legali ISTAT](https://www.istat.it/note-legali/) | Consentita con attribuzione e indicazione delle modifiche |
| `src/data/italy-regions.json` | **Non dimostrata.** Il file cita ISTAT ed Eurostat/GISCO insieme, senza edizione né procedura | Da ricostruire | Da chiarire |

## Avviso per i confini NUTS

> © EuroGeographics for the administrative boundaries

Nelle pagine italiane: «© EuroGeographics per i limiti amministrativi»
(traduzione proposta, in attesa di conferma).

La presenza della geometria NUTS in questo repository **non** ne autorizza il
riuso o la ridistribuzione: le condizioni pubblicate non la menzionano e la
richiesta di chiarimento a Eurostat e a EuroGeographics è aperta. Chi vuole
riusarla deve scaricarla da
[GISCO](https://gisco-services.ec.europa.eu/distribution/v2/nuts/) e seguirne le
condizioni.

Provenienza, trasformazioni e verifiche: [`docs/data-loader.md`](docs/data-loader.md),
sezione «Asset geografici».
