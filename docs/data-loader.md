# Data Loader

Ogni file `.json.py` in `src/data/` è un **data loader** per una pagina specifica: produce JSON consumato dalle pagine Observable. Due regimi:

- **mart** (preferito) — legge una tabella mart dichiarata nella pipeline, nessuna SQL nel frontend;
- **clean** (legacy) — aggrega dal clean con DuckDB, per i dataset senza mart equivalente.

Il loader resta un file per pagina: il contratto dati condiviso è in `_views.py`.

## Naming

Il nome del file segue lo slug URL della pagina (con trattini), eventualmente con un suffisso che specifica la vista:

- `<slug-url>.json.py` — loader principale per una pagina
- `<slug-url>-<vista>.json.py` — loader per una vista specifica (es. per regione, per comune)

Esempi:
- `aifa-spesa.json.py` — loader per la pagina "Spesa farmaceutica"
- `irpef-regioni.json.py` — vista aggregata per regione
- `ispra-comuni.json.py` — vista aggregata per comune

Lo slug interno (con underscore, es. `aifa_spesa_consumo`) che identifica il parquet su GCS viene passato come parametro `slug=` a `load_dataset()` — non ha relazione col nome del file.

## Contratto dati: `_views.py` (mart, non SQL)

I loader nuovi leggono i **mart** dichiarati nel registry del repo e non
scrivono SQL: l'aggregazione vive nella pipeline, dove è testata.

```python
import sys
sys.path.insert(0, "src/data")
from _views import group_rows, mart_rows, write

trend = mart_rows(
    "anac_bandi_gara__mart_annuale",          # <dataset>__<table> del registry
    select={"anno": "anno", "n_lotti": "n_lotti"},
    since=2016,                                # perimetro editoriale
    until="last_complete",                     # anno corrente escluso: partizione parziale
)
write({"trend": trend})
```

Regole:

- il path del mart viene dal registry (`marts[].location`), non costruito a mano;
- gli anni vengono dal registry: `dataset_years(slug, since=..., until=...)`.
  `multi_file=True` → `partitions`; `multi_file=False` → `period`. Mai
  `range(YYYY, YYYY)` o `years=[YYYY...]`;
- un mart assente è un errore leggibile, non una pagina vuota;
- per un mart partizionato per anno il loader deve avere successo in < 10 s
  (lettura unica via DuckDB, glob espanso una volta).

I loader che restano su `clean` (perché non hanno un mart equivalente) usano
ancora `_util.load_dataset()` / `safe_connect()`: migrano quando il mart
corrispondente esiste.

### Due regole non negoziabili

1. **Niente anni hardcoded.** `years=[2023]` con un commento «il file contiene
   1990-2023» è il modo in cui `ispra-emissioni-ghg` si è rotto quando la
   pipeline ha pubblicato il 2024: `_parquet_exists` confrontava l'anno del
   path, non trovava il 2023 e il loader scriveva `[]`. Gli anni vengono dal
   mart (`mart_rows`) o dal registry (`dataset_years`/`available_years`).
   `npm run lint` esegue `check-loader-years` e blocca una finestra scritta a
   mano.
2. **Niente output vuoto.** `load_dataset`/`raw_sample` ora **falliscono** se
   nessun anno richiesto ha un parquet: un `[]` produce una pagina che va in
   errore nel browser senza che il build se ne accorga. Se un dataset è
   davvero senza dati, l'errore deve dirlo nel job. Gli anni richiesti e
   assenti vengono comunque segnalati su stderr: un anno che sparisce non deve
   passare in silenzio.

`npm run audit` (step CI dopo il build) verifica output vuoti, path GCS
hardcoded, `published` senza superficie, copertura regioni delle mappe e
`period` delle pagine fermo a un anno completo già pubblicato (o più avanti
dei dati). Gli anni pubblicati sono in `catalog.json → published_years`.

`observable build` esegue i loader in sequenza (58 loader = ~694 s in CI):
`scripts/prefetch.py` li esegue in parallelo (4 worker) e scrive la cache che
il build riusa. Un loader che fallisce ferma il prefetch.

## Utility condivisa (`_util.py`)

`_util.py` fornisce `load_dataset()`, `_parquet_exists()` e `_parquet_refs()`
per evitare di replicare logica GCS/DuckDB in ogni loader.

Per i dataset di repo dominio (siope, eurostat, conto-annuale, ...) il path
GCS reale può divergere dal pattern canonico (prefix per repo, layout flat):
passa il `location` dal registry a `load_dataset()` e le refs HTTPS vengono
derivate dal path reale invece che dallo slug.

## Catalogo e temi (dal registry)

`catalog.json.py` e `themes.json.py` sono data loader "di sistema" che leggono
i registry fusion di TUTTI i repo del Lab (dataset-incubator, open-politica,
open-conto-annuale, eurostat, dcl-bologna, open-siope, rna-aiuti-stato) e
alimentano index, pagine tema e sidebar:

- `_registry.py` — logica condivisa e testata: `fuse_registries()` (dedup per
  slug, priorità = ordine `REGISTRY_REPOS`, entry con `registry_source`),
  `resolve_url_slug()` → `lab_connectors.registry.to_url_slug`, `build_catalog()`, `build_themes()`
- `catalog/themes.json` (repo root) — config editoriale dei temi: mappa `categories`
  del registry → tema pubblico. Single source of truth, consumata da `_registry.py`.

I temi sono **dinamici**: un dataset entra in un tema se ha una pagina explorer
(`src/dataset/<url-slug>.md`) e la sua `category` è mappata in `catalog/themes.json`.

I dataset senza pagina explorer restano nel catalogo (index "Tutti i dataset")
ma non entrano nei temi né nella sidebar.

## Moduli JS condivisi (`src/import/`)

Dalla Fase 1 (2026-06), le pagine dataset possono importare moduli condivisi da `src/import/`:

- `geo-utils.js` — `normalizzaReg()`, `loadItalianRegions()`, `buildMapLookup()`, `buildRegLookupWithTrentino()`
- `format-utils.js` — `num()`, `euro()`, `euroCompact()`, `pct()`, `unit()`, `numFix()`, `tableFormat()`

`tableFormat()` supporta `decimals: N` per campi con virgola (es. indici, Gini, densità).

Vedi `src/dataset/entrate-stato.md` come esempio di pagina che li usa.

## Asset geografici

File statici in `src/data/`: non sono loader, il build li copia così come
sono e la pagina li legge con `FileAttachment`. Ogni file ha una voce in
`src/import/geometrie.js` (fonte, avviso, condizioni, ridistribuzione): da lì
vengono l'avviso sotto la mappa e la voce «Confini della mappa» delle schede.
Una geometria senza voce fa fallire i test, e nel sito quella mappa non viene
disegnata. Riepilogo in
[`NOTICE.md`](../NOTICE.md).

### `nuts3-2021-60M.geojson`

Confini delle regioni europee, usati dalle mappe con `level: nuts3`.

- **Fonte**: Eurostat — GISCO, dataset NUTS, edizione **2021**, scala **1:60M**,
  CRS **EPSG:4326** (<https://gisco-services.ec.europa.eu/distribution/v2/nuts/>).
- **Condizioni**: solo uso non commerciale, con l'avviso «© EuroGeographics per
  i limiti amministrativi» («© EuroGeographics for the administrative
  boundaries» nelle pagine inglesi). Fonte:
  [condizioni GISCO](https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units),
  consultate il 22/12/2026. La formula italiana è una nostra proposta di
  traduzione, in attesa di conferma.
- **Ridistribuzione**: da chiarire. Le condizioni non la menzionano; la domanda
  a Eurostat e a EuroGeographics è aperta.
- **Derivato, non copia**: solo NUTS3 — 1.502 delle 1.514 unità GISCO. Escluse
  le 12 che la mappa continentale non inquadra (Canarie, Guyana, Guadalupa,
  Martinica, Riunione, Mayotte). Coordinate arrotondate a 3 decimali (~110 m),
  proprietà ridotte a `{id, na}`.
- **Verifica**: codici e nomi confrontati con `NUTS_RG_60M_2021_4326.geojson`
  di GISCO — 1.502 su 1.502 comuni, nessun codice nostro fuori da GISCO.

### `regioni.topojson`

Confini delle regioni italiane (`level: regioni` e mappe delle dashboard).
Provenienza ricostruita il 22/12/2026.

- **Fonte**: ISTAT, confini delle unità amministrative a fini statistici al
  **1° gennaio 2026**, versione generalizzata, regioni
  ([pagina](https://www.istat.it/notizia/confini-delle-unita-amministrative-a-fini-statistici-al-1-gennaio-2018-2/),
  [archivio](https://www.istat.it/storage/cartografia/confini_amministrativi/generalizzati/2026/Limiti01012026_g.zip)).
  Shapefile `Reg01012026_g_WGS84`, WGS84 / UTM 32N; sha256 dell'archivio
  `b011a590656c3a3ebc297fba80726a376aa843b6f164641cf6a4a990021a81d6`.
- **Licenza**: CC BY 4.0 secondo le
  [note legali ISTAT](https://www.istat.it/note-legali/), con menzione della
  fonte e indicazione delle modifiche.
- **Trasformazione**: riproiezione in WGS84 (EPSG:4326), separazione dei
  poligoni multipli (da 20 regioni a 426 geometrie), uscita TopoJSON
  quantizzata. Nessuna semplificazione. Comando equivalente, verificato con
  mapshaper 0.7.22:

  ```bash
  mapshaper regioni.shp -proj wgs84 -explode -o regioni.topojson format=topojson
  ```

- **Verifica**: archi e oggetti identici al nostro file; differisce solo
  l'ultima cifra di `scale[0]` e `translate[0]`. Rispetto all'originale: stessi
  65.740 vertici e 436 anelli, scostamento massimo 2,60 m (mediana 0,81 m),
  area totale +0,08 km² su 302.094,29 km².
- **Non dimostrato**: strumento, versione e comando usati in origine. Il commit
  che ha aggiunto il file (`a2f2838`) non li riporta.
