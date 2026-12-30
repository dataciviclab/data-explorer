# Scheda dataset — modello e flusso

Stato: **in uso**, route `/schede/[slug]`. Non sostituisce ancora
`/dataset/*`: le pagine curate restano, le schede sono additive.

## Perché esiste

Una scheda deve costare ~0 in codice e non deve far interrogare GCS al build:

```
pipeline → registry + mart
               │
     catalog/cards/<registry_source>/<url_slug>.yml   (editoriale, opzionale, DE)
               │
     scripts/build_cards.py         (1 query per blocco, fuori dal build)
               │
     src/data/cards.json            (artefatto, gitignored)
               │
     build OF → /schede/<url_slug>  (route dinamica, nessuna query)
```

## Il file editoriale (opzionale)

`catalog/cards/<registry_source>/<url_slug>.yml` contiene **solo ciò che il
catalogo non ha**. Se il file manca, non c'è scheda. Se c'è, i campi presenti
vincono sul catalogo.

La cartella è il `registry_source` del dataset (il repository che lo registra):
serve all'ordine dei file e non entra in URL, `page_url` o contenuti.

- Un file fuori posto (direttamente in `catalog/cards/` o più in basso) o lo
  stesso `url_slug` in due file è un errore ovunque. `.yml` e `.yaml` valgono
  uguale e il confronto ignora le maiuscole.
- Una cartella diversa dal `registry_source` corrente è un errore nella CI
  delle PR (`npm run cards -- --strict-folders`) e un avviso nella giornaliera:
  si corregge spostando il file.

```yaml
dataset: anac_bandi_gara        # obbligatorio: slug DI
title: Bandi di gara pubblici ANAC
description: "..."              # override; default = catalogo
source: ANAC — Autorità Nazionale Anticorruzione
source_url: https://dati.anticorruzione.it/
license: CC-BY-SA 4.0
intro: "Testo di apertura."     # opzionale

blocks:                         # la pagina è la composizione di questi blocchi
  - type: kpi
    measures:
      - {mart: anac_bandi_gara__mart_annuale, x: anno, y: n_lotti,
         label: Lotti pubblicati, format: num, delta: true}

  - type: series
    mart: anac_bandi_gara__mart_annuale
    x: anno
    y: n_lotti
    y_label: Lotti pubblicati
    y_format: num
    title: Lotti pubblicati per anno
    note: "Dal 2007 all'ultimo anno completo."

  - type: ranking
    mart: anac_bandi_gara__mart_top_stazioni
    x: anno
    dimension: denominazione_amministrazione_appaltante
    dimension_label: Stazione appaltante
    measure: importo_totale
    measure_label: Importo dei lotti
    measure_format: euroCompact
    top: 20
    title: Top 20 stazioni appaltanti

notes:
  - "Gli importi escludono i lotti con importo sospetto."
```

### Blocchi disponibili (v0)

| Tipo | Campi | Note |
|---|---|---|
| `kpi` | `measures[{mart,x,y,label,format,delta}]` | ogni card porta la propria `series`; `delta: true` mostra la variazione sull'**anno scelto**, non primo→ultimo |
| `series` | `mart,x,y,x_label,y_label,y_format,secondary,secondary_label,secondary_count,title,note` | linea + punti, anno corrente escluso; `secondary` = seconda linea già presente nel mart (media UE, media paese); `secondary_count`: sotto |
| `series_by` | `mart,x,y,dimension,dimension_label,top,x_label,y_label,y_format,title,note` | una linea per valore di `dimension` (mart long `x` × dimensione × misura); `top` (default 8) tiene le serie più alte nell'ultimo anno completo; il grano `(x, dimension)` dopo `where` deve essere unico, altrimenti errore |
| `composition` | `mart,x,y,by,by_label,y_label,normalize,title,note` | barre stacked per anno; `normalize: true` (default) = quote 100% |
| `map` | `mart,x,dimension,dimension_label,measure,measure_label,measure_format,level,aggregation,title,note` | coropletica; `level: regioni` (default, Italia) o `level: nuts3` (regioni europee, join sul codice NUTS); `aggregation: sum` (default), `avg`, `median` per più righe della stessa area dopo `where` — senza `aggregation` dichiarata, più righe per area sono un errore |
| `ranking` | `mart,x,dimension,dimension_label,dimension_lang,measure,measure_label,measure_format,top,view,first_year,last_year,title,note` | top N **per anno**; `view: table` (default) o `view: bars` — stesso contratto dati, due renderer; `first_year`, `last_year`: sotto |

Tutti i blocchi dati accettano:

- `where: {colonna: valore}` — uguaglianza, oppure `{colonna: [valore1, valore2]}`
  per l'appartenenza (`in`); niente operatori né SQL (es. `{livello: regione}` per
  un mart che mescola nazione, regioni e province);
- `y_format` / `measure_format`: `num`, `euroCompact`, `pct`, `mlnEur`
  (valore già in milioni di euro).

`ranking` con `view: bars` e non `table` **non** è un blocco nuovo: le righe
`{label, value, year}` sono le stesse, cambia il renderer. Così il selettore
anno funziona identico e non esiste una seconda logica di build da tenere
allineata.

Due dichiarazioni opzionali aggiungono contesto ai dati, senza letture in più:

- `ranking` con `first_year` e `last_year` (nomi di colonne, sempre insieme e
  senza `x`): ogni riga porta `first_year` e `last_year`, il periodo del
  confronto. Un periodo assente, non intero o rovesciato non viene scritto: la
  riga resta e il producer lo segnala;
- `series` con `secondary_count: {column, not_null}`: ogni punto porta `n`,
  quanti valori distinti di `column` hanno `not_null` valorizzato in
  quell'anno, con lo stesso `where` del blocco senza il filtro su `column`.
  Per la media UE di Eurostat sono i paesi UE27 con dati.

### Selettore anno

Se la scheda ha almeno una `series` o un `ranking`, la pagina mostra un
`Inputs.select` con gli anni presenti nei dati. La scelta si propaga a:

- le card `kpi` (valore e `delta` sull'anno scelto);
- le righe del `ranking` (top N **di quell'anno**, non dell'ultimo);
- `series` e `map` restano sull'intera serie / ultimo anno completo (sono
  già temporali per natura).

Default: l'ultimo anno del ranking, altrimenti l'ultimo della serie.

`view` resta come **scorciatoia legacy**: `view: {mart,x,y,...}` equivale a un
blocco `kpi` (y e y2) + un blocco `series`. Non si possono usare `view` e
`blocks` nello stesso file.

### Testi in inglese (`*_en`, opzionali)

Per la versione inglese del sito (U-05) ogni testo editoriale può avere una
traduzione accanto al campo italiano, con lo stesso nome più `_en`. Sono
**solo additivi**: non cambiano query, filtri, calcoli né l'uscita italiana, e
il producer li copia in `cards.json` solo se scritti nella scheda.

| Dove | Campi `*_en` ammessi |
|---|---|
| scheda | `title_en` (esce come `name_en`), `description_en`, `intro_en`, `notes_en` |
| `kpi` | `label_en` in ogni voce di `measures` |
| `series` | `title_en`, `note_en`, `x_label_en`, `y_label_en`, `secondary_label_en` |
| `series_by` | `title_en`, `note_en`, `x_label_en`, `y_label_en`, `dimension_label_en` |
| `composition` | `title_en`, `note_en`, `x_label_en`, `y_label_en`, `by_label_en` |
| `map` | `title_en`, `note_en`, `dimension_label_en`, `measure_label_en` |
| `ranking` | `title_en`, `note_en`, `dimension_label_en`, `measure_label_en` (più `dimension_lang`, sotto) |

Regole (il producer fallisce se non sono rispettate):

- un `*_en` è testo non vuoto e richiede il campo italiano corrispondente;
- `notes_en` è una lista con **una voce per ogni nota** di `notes`, nello
  stesso ordine;
- i valori dei dati e le descrizioni delle colonne restano in lingua originale.

```yaml
title: PIL territoriale
title_en: "Territorial GDP"
notes:
  - "Valori in milioni di euro, prezzi correnti."
notes_en:
  - "Values in millions of euros, current prices."
```

In uscita il producer aggiunge anche:

- `x_label_en: "Year"` a `series`, `series_by` e `composition` che usano l'asse X
  predefinito («Anno»), anche se la scheda non ha altri testi inglesi;
- `theme_name_en`, preso dal catalogo dei temi;
- `warning_codes`: codici stabili e indipendenti dalla lingua, nello stesso
  ordine di `warnings` (che resta in italiano). Valori: `missing_description`,
  `missing_source`, `missing_license`, `missing_title`, `no_blocks`,
  `missing_parquet`. Chi legge `cards.json` deve ignorare un codice che non
  conosce.

Un testo originale già in inglese (per esempio una descrizione del registry
Eurostat) si dichiara come `description` più `description_en` con lo stesso
testo: la pagina inglese non lo marca come italiano.

#### Lingua dei valori di una classifica (`dimension_lang`)

Nella pagina inglese i valori della dimensione di un `ranking` (nomi di enti,
province, regioni) restano nella lingua originale e la tabella li marca
`lang="it"`. Se la colonna è già in inglese, il blocco lo dichiara:

```yaml
  - type: ranking
    dimension: geo_label_en
    dimension_lang: en      # opzionale: "it" (default) o "en"
```

- ammesso solo nei blocchi `ranking`, con i valori `it` ed `en`: il producer
  rifiuta qualunque altro valore;
- assente = `it`: il producer lo copia in `cards.json` solo se scritto, quindi
  le schede che non lo dichiarano restano identiche;
- non cambia query, dati né la pagina italiana.

### Campi vietati

Vivono nel catalogo, copiarli crea drift: `name`, `period`, `rows`,
`clean_rows`, `columns`, `stage`, `category`, `registry_source`, `source_id`,
`mart_refs`, `location`, `slug`, `url_slug`. Il produttore fallisce se li
trova. Fallisce anche se: `dataset` non esiste in ACB, il nome del file non è
lo `url_slug`, lo stesso dataset è in due file, un `mart` non è tra i
`mart_refs`, un blocco è incompleto o di tipo sconosciuto.

## Componenti e pagina

- `src/import/blocks.js` — componenti condivisi (`renderBlocks`): KPI, serie,
  composizione, mappa (regioni e NUTS3), ranking tabella/barre. Non importano
  npm (limite delle pagine dinamiche OF); ricevono `html`, `plot`, `width`,
  `fmt` (e `geo`, `d3` per le mappe) dalla pagina.
- `src/schede/[slug].md` — assemblaggio: header, intro, avvisi, blocchi,
  dizionario, provenienza, limiti. ~100 righe, non si tocca per dataset.
- `scripts/build_cards.py` — risolve i dati dei blocchi dai mart e li scrive
  nel card JSON. È l'unico punto che parla con GCS.

## Comandi

```bash
npm run cards:dry        # tabella slug → blocchi/mart/punti/stato, non scrive
npm run cards            # aggiorna solo ciò che è cambiato
npm run cards -- --only anac-bandi-gara   # forza quel dataset, riusa gli altri
npm run cards -- --force                  # ignora la cache (tutte le schede)
npm run card:new <slug>  # crea lo stub nella cartella del registry_source
npm run build:loaders    # legge cards.json, nessuna query GCS per le schede
```

In CI `npm run cards` è uno step prima del build (`deploy.yml`).

## Freschezza, cache e riuso

La scheda è **incrementale**. Ogni card porta un `fingerprint` calcolato da:

- hash del produttore (`build_cards.py`, `_views.py`, `_registry.py`);
- contenuto del file editoriale (ogni modifica invalida);
- campi del catalogo usati dalla scheda;
- `latest_run` della pipeline (la pipeline ha rigenerato i mart?);
- ultimo anno completo (a gennaio le serie cambiano perimetro).

Stesso fingerprint ⇒ la card precedente viene riusata **così com'è** (stesso
`generated_at`), senza interrogare i mart. `src/data/cards.json` è in cache tra
un run e l'altro: un deploy che non tocca le schede costa ~1 s, non N query.

| Evento | Loader eseguiti | Schede interrogate |
|---|---|---|
| 1 dataset (dispatch `data_updated`) | quelli che ne leggono i mart | 1 (forzata dallo slug) |
| push di codice su 1 loader | 1 | 0 (fingerprint invariato) |
| modifica di un `.yml` editoriale | 0 | 1 |
| `_util`/`_registry`/`_views`/requirements | tutti (deploy) | tutte (cambia il produttore) |
| `catalog_updated` (solo metadati) | 0 | 0 |

`full_refresh=true` svuota la cache dei loader **e** rigenera tutte le schede
(`--force`): un refresh completo non può lasciare le schede indietro rispetto
alle pagine.

Il PR check **non** fa il full: usa la cache, esegue i loader toccati dal diff e
lascia la validazione della dipendenza/contratto al deploy. Conseguenza
dichiarata: un PR che tocca **solo** `requirements.txt` è verde senza che un
loader sia mai girato — **merge verde ≠ deploy verde**. Se il deploy è rosso,
main non pubblica finché non si corregge.

### Refresh mirato di un dataset

```bash
# da un repo dati, dopo aver ripubblicato i mart di X
gh api repos/dataciviclab/data-explorer/dispatches \
  -f event_type=data_updated \
  -f client_payload[datasets]=<slug_di_X>
```

Il deploy invalida i loader che leggono i mart di X (`scripts/invalidate_cache.py`
li trova dal sorgente: `bdap_entrate_stato` → `bdap-entrate` +
`entrate-vs-spese`), rigenera la card di X e lascia tutto il resto in cache.
`workflow_dispatch` ha gli stessi input (`datasets`, `full_refresh`).

**Chi manda l'evento (stato attuale).** Nessun workflow del workspace emette
`data_updated` né `catalog_updated`: il ricevitore c'è, il trasmettitore no.
Finché il dispatch non parte dai produttori (dopo il sync dei mart, e da ACB
quando pubblica `context`), la freschezza resta **manuale**: un push di codice
o un `workflow_dispatch`. È il primo follow-up, non un dettaglio.

Dopo il build, lo step *Smoke — i loader invalidati sono girati* verifica che
ogni output invalidato esista davvero in cache: se un loader è fallito e il
build ha servito lo stale, il deploy si ferma invece di pubblicare numeri
vecchi. Con la cache svuotata non c'è fallback: un loader rotto fa fallire il
build (verificato).

## Migrare le pagine curate

- **Strutturali** (KPI + 1-2 viste + tabella + limiti): si esprimono in blocchi
  e la pagina `.md` sparisce.
- **Analisi bespoke** (calcoli, confronti, ipotesi: es. `chi-cattura-la-crescita`,
  `mit-incidentalita`): restano `.md` e vengono linkate dalla scheda.
- Un blocco nuovo diventa un tipo solo se serve **3+ pagine**. Altrimenti è
  codice in quella pagina.

## Cosa manca (qualità, non tecnica)

- **Licenza**: assente in tutti i registry; senza, la scheda dice "non dichiarata".
- **Descrizioni colonne**: ~10% compilate nel catalogo.
- **Periodo**: il registry può essere più stretto dei file pubblicati
  (ANAC: `period` 2016–2025, mart 2007–2026). La scheda mostra entrambi.
- **Vista automatica**: oggi va dichiarata (blocchi o `view`); il resolver
  mart+anno+misura è il passo successivo, il file resta come override.

## Responsive

Le schede si leggono a 320px come a 1200px, e non è una promessa: è misurato.
`width` arriva dalla pagina (reagisce al resize), quindi i grafici si
ridisegnano; i margini invece erano costanti e a 375px tagliavano i valori
delle barre. Ora:

- il margine sinistro delle barre si ferma al **40% della larghezza** e
  l'etichetta si tronca (`…`), il nome intero resta nel tooltip;
- il margine destro è dedicato alla stringa del valore più lunga;
- le mappe prendono l'altezza dalla larghezza (240–540px) invece di 540 fissi;
- le tabelle larghe (dizionario) scorrono dentro il loro contenitore, non
  spostano il documento.

Il calcolo dei margini è puro ed è coperto in `tests/test_blocks.test.mjs`:
il renderer non è testabile in Node, la geometria sì.

## Limiti tecnici noti

- Le pagine **dinamiche** di OF non iniettano `Inputs`/import `npm:`: le
  tabelle sono HTML statico.
- Le serie sono a punti annuali; niente filtri o drill-down (restano Streamlit
  / Query SQL).
