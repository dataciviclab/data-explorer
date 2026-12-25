# data-explorer — I dati del DataCivicLab, esplorabili

**Il catalogo pubblico dei dati del Lab: cerca, filtra e interroga i dataset puliti del DataCivicLab.**

**Live**: [explorer.dataciviclab.org](https://explorer.dataciviclab.org)

## Cosa trovi

Dataset puliti (clean parquet) pubblicati dal Lab, organizzati per tema:

| Tema | Esempi |
|---|---|
| **Territorio e ambiente** | rifiuti urbani, capacità rinnovabile, emissioni, incidentalità |
| **Finanza pubblica** | IRPEF comunale, entrate stato, FSC, coesione, partecipate |
| **Sanità** | spesa farmaceutica, strutture ASL, posti letto |
| **Welfare e lavoro** | dipendenti pubblici, pensioni, popolazione |
| **Giustizia** | flussi civili |
| **Terzo settore** | cinque per mille |

Il catalogo completo è sulla [home page live](https://explorer.dataciviclab.org), con ricerca per tema e stato di pubblicazione.

Alcuni dataset hanno una **scheda** (`/schede/<slug>`) con KPI, serie, mappa e
classifiche generati dai mart: metadati dal catalogo, un file editoriale di
poche righe, nessuna query a GCS durante il build. Le pagine curate restano su
`/dataset/<slug>`.

## Per chi è

- **Cittadini e giornalisti** — esplorano i dati pubblici senza scrivere codice
- **Analisti** — interrogano i parquet con DuckDB
- **Contributor** — aggiungono pagine dataset al catalogo

## Setup (per sviluppatori)

```bash
npm install --legacy-peer-deps
pip install -r requirements.txt
npm run dev:loaders   # loader Python e generatori (sviluppo locale)
```

`npm run dev` e `npm run build` compilano il sito **da uno snapshot dei dati**
installato in `src/data/` (U-02): non eseguono Python né loader e falliscono
se lo snapshot manca. Procedura in [`docs/snapshots.md`](docs/snapshots.md).

Apri http://localhost:3000

## Come funziona

- **Data loader**: script Python in `src/data/` leggono i parquet da GCS via DuckDB a build time e producono JSON aggregato
- **Schede dataset** (`/schede/<slug>`): un produttore fuori build (`npm run cards`) legge i mart e scrive un JSON statico; il build non interroga GCS. L'editoriale vive in `catalog/cards/<registry_source>/*.yml`
- **Deploy**: GitHub Pages via CI — il sito si compila da uno snapshot dei dati (`npm run build` → `explorer.dataciviclab.org`), senza loader né GCS ([`docs/snapshots.md`](docs/snapshots.md))

## Stack

- **Observable Framework** — static site generator
- **Observable Plot** — chart
- **DuckDB** — query engine per parquet su GCS
- **Python** — data loader

## Contribuire

- [CONTRIBUTING.md](CONTRIBUTING.md) — come aggiungere una pagina dataset
- [docs/explorer-ready-checklist.md](docs/explorer-ready-checklist.md) — criteri per pubblicare un dataset nel catalogo
- [docs/dataset-page-standard.md](docs/dataset-page-standard.md) — principi guida di una pagina dataset
- [docs/TEMPLATE-dataset-page.md](docs/TEMPLATE-dataset-page.md) — template operativo per nuove pagine

## Licenza

Il codice è sotto licenza [MIT](LICENSE). I confini geografici di terzi usati
dalle mappe non rientrano nella licenza MIT: fonti e condizioni in
[NOTICE.md](NOTICE.md).

Parte del [DataCivicLab](https://github.com/dataciviclab).
