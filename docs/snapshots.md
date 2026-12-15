# Snapshot dei dati (U-02): procedure operative

Specifica: lab-ops, `proposals/platform-redesign/docs/SNAPSHOTS.md` (v3). Qui
solo come si usa e come si gestisce la pipeline in questo repository.

> **Stato.** Pipeline **attiva in produzione** (cutover U-02, 15/12/2026):
> il **deploy** compila dallo snapshot e il **job dati** gira ogni giorno alle
> 04:00 UTC (oltre all'avvio manuale). Gli eventi `catalog_updated`/`data_updated`
> sono dichiarati ma **non esistono producer automatici**: un dispatch manuale è
> tecnicamente possibile per chi ha permessi di scrittura e richiede un **GO
> preventivo**. Credenziali e attivazione dei producer richiedono
> un'autorizzazione separata (SNAPSHOTS.md §8): nessun token è creato qui. Lo
> snapshot si pubblica solo da `main`.

## Due pipeline separate

| | Job dati (`data.yml`) | Job sito (`deploy.yml`) |
|---|---|---|
| Esegue | loader Python, `build_cards.py`, `build_projects.py` | solo Node: `npm run build` |
| Scrive | branch orfano `snapshots` (fast-forward) | GitHub Pages |
| Freschezza | `--stale error`: non pubblica dati stantii | `--stale warn`: avviso, pubblica l'ultimo snapshot valido |
| Permessi | `contents: write` | `contents: read`, `pages: write`, `id-token: write` |

Inneschi del job dati: `schedule` (04:00 UTC), `workflow_dispatch`,
`repository_dispatch` `catalog_updated`/`data_updated` (quando il producer avrà
le credenziali autorizzate).

Inneschi del deploy: push su `main`, `workflow_run` di `data.yml` riuscito
**sul branch `main`** (nuovo snapshot), `workflow_dispatch` con `sha` opzionale
che deve appartenere alla storia di `snapshots` (controllo con l'API di compare).

Il sito consuma **uno SHA** di `snapshots`, risolto una volta all'inizio del
job, e lo dichiara in `_snapshot.json`, nel `<meta name="dcl:snapshot">` di
ogni pagina e nel footer («Snapshot dei dati» con lo SHA breve e il link al
commit di `snapshots`).

## Comandi locali

| Comando | Dati | Prerequisiti |
|---|---|---|
| `npm run build`, `npm run dev`, `npm run preview` (predefiniti) | snapshot installato in `src/data/` | snapshot installato (sotto); nessun Python, nessun loader |
| `npm run build:loaders`, `npm run dev:loaders` | loader Python e generatori (job `integration` di `pr-check.yml` e sviluppo locale) | `pip install -r requirements.txt`, accesso ai parquet; `PYTHON3` se `python3` non esiste (Windows: `PYTHON3=python`) |

Le varianti `:loaders` non sono più usate dal deploy: restano per il job
`integration` di `pr-check.yml`, che valida i loader toccati da una PR contro
GCS, e per lo sviluppo locale.

## Build del sito da snapshot

```bash
git fetch origin snapshots
git worktree add --detach ../snapshot <SHA>
node scripts/snapshot-site.mjs install ../snapshot --sha <SHA>   # fail-closed
npm run build                                                     # prebuild: check
node scripts/snapshot-site.mjs stamp dist/observable
```

**Date di modifica deterministiche (R-01).** Framework scrive nelle pagine il
`lastModified` di ogni FileAttachment. `install` dà agli artefatti dello
snapshot il loro `produced_at` e a ogni file versionato (`git ls-files -z`,
tutto il repository) l'ora del commit HEAD, che funziona anche con un checkout
shallow. Il `lastModified` dei file versionati cambia quindi a ogni commit del
sito, ma è identico tra i job e i rilanci dello stesso commit: è voluto. Senza
`.git` (tarball, uso locale) serve `--mtime <epoch>` in secondi, altrimenti
`install` si ferma. `stamp` rifiuta un output con un `lastModified` fuori
dall'insieme ammesso (`produced_at` degli artefatti ∪ ora di HEAD). Il deploy
(`deploy.yml`) passa da `install` e `stamp`: è deterministico a parità di
snapshot e commit.

`npm run build` (e `dev`, `preview`):

1. `prebuild` = `node scripts/snapshot-site.mjs check`: verifica che ci siano
   l'output di ogni loader, `cards.json`, `projects.json`, le pagine progetto e
   l'installazione registrata (`.snapshot/installed.json`, da cui vengono lo
   SHA del footer e dei `<meta>`).
   Non genera nulla e non esegue Python. Sostituisce **entrambi** gli hook
   `ensure-cards` ed `ensure-projects`; l'impronta `projects.inputs.json` non
   serve e non è nello snapshot.
2. `generate-config.mjs` legge `catalog.json` e `themes.json` da `src/data/`
   (file dello snapshot), mai da `src/.observablehq/cache` né dai loader, e
   scrive `interpreters: { ".py": null }`.
3. `npm-pins.mjs seed`, guardia di rete `npm-guard.mjs` e `npm-pins.mjs
   verify`: import `npm:` alle versioni e ai byte di `npm-pins.json` (R-11).

Qualunque artefatto mancante, incompleto, alterato o non validato ferma il
build con codice 1. Il job di verifica gira con `PYTHON3=false`.

**Indice e schema.** `install` (e `snapshot.py validate` nel job dati)
valida l'indice contro lo schema canonico di lab-ops, di cui
`schemas/snapshot-index.schema.json` è la copia versionata byte per byte
(commit e blob git in `scripts/index_schema.py`; nessun fetch remoto nel
build). I due validatori, Python e JS, usano le stesse fixture
(`tests/fixtures/snapshot-index/`). Se lo schema cambia in lab-ops, si
aggiornano insieme la copia, `CANONICAL_SCHEMA` e le fixture.

**Installazione atomica.** `install` copia tutto in `.snapshot/staging-*`,
verifica di nuovo gli sha256, sposta gli artefatti attuali in un backup e solo
allora mette i nuovi al loro posto; `.snapshot/installed.json` (con lo sha256
di ogni artefatto) si scrive per ultimo. Un errore in qualunque passo (per
esempio EPERM su un file bloccato) ripristina lo snapshot precedente, senza
insiemi misti. Ogni pagina progetto generata presente nel checkout e non
prevista dallo snapshot (dell'installazione precedente o lasciata dal percorso
con i loader, anche senza `installed.json`) viene tolta dentro lo stesso
meccanismo di backup e rollback; le pagine sorgente (`index.md`,
`ecosistema.md`) non sono mai toccate. `check` (il `prebuild`) ricalcola lo
sha256 di ogni artefatto installato e rifiuta le pagine generate estranee: un
file modificato o aggiunto dopo `install` ferma il build.

Il file installato porta come data di modifica il `produced_at` della sua
voce nell'indice, cioè quando il dato è stato calcolato (per un file riusato,
la run che lo ha calcolato davvero): Framework la scrive nelle pagine
(`lastModified`), quindi lo stesso snapshot produce lo stesso sito in job
diversi. Non è una data di freschezza: quella viene da `source_updated_at` e
`last_run`.

## Tre date, mai confuse

| Campo | Dove | Significato |
|---|---|---|
| `generated_at` | `index.json`, `_snapshot.json` | quando il job dati ha prodotto **questi dati**. Non cambia se una run trova i dati invariati (con `snapshot_id` e `producer`) |
| `source_updated_at` | `inputs[]`, `<meta name="dcl:data-updated">`, footer («Catalogo aggiornato al») | quando la fonte a monte (ACB) è cambiata: è la freschezza mostrata |
| `last_run.at`, `validation.validated_at` | `index.json`, `_snapshot.json` | ultima esecuzione **riuscita** e validata del job dati; `last_run.data_changed` dice se ha cambiato i dati |

Ogni run riuscita pubblica l'indice (decisione del 05/12/2026): a dati
invariati il commit su `snapshots` contiene solo `index.json` (circa 7 KB
compressi, ≈ 2,5 MB/anno). Una run fallita, o un push rifiutato, non pubblica
e non fa avanzare `last_run`. `last_run.at` e `validation.validated_at` sono
il momento in cui la validazione si è conclusa con successo; `inputs[].fetched_at`
è l'acquisizione effettiva del registry (data della sua cache), non l'ora della
run. Il determinismo si verifica sugli sha256 dei file a parità di input, non
sull'indice, che cambia a ogni run riuscita. La freschezza operativa si ricostruisce dallo
snapshot stesso, qualunque workflow costruisca il sito: il job sito avvisa
(`::warning::`) se una fonte o `last_run.at` supera 26 h.

## Bootstrap (prima esecuzione)

Finché `snapshots` non esiste:

- `deploy.yml` fallisce con «nessuno snapshot pubblicato»;
- `data.yml` rifiuta ogni esecuzione tranne quella **manuale con
  `full_refresh`** (`snapshot.py build` senza base esige `--full`);
- prima del bootstrap va mergiato l'emendamento dello schema dell'indice in
  lab-ops (`last_run`, `validation.validated_at`, `files[].last_complete_year`). Le
  esecuzioni pianificate o su evento non avviano mai un refresh completo.

Procedura (solo con autorizzazione di Matteo, egress fino a ~9,1 GB):

1. Actions → «Data snapshot (U-02)» → Run workflow su `main`, `full_refresh` = true.
2. Verificare nel riepilogo: snapshot pubblicato, numero di file, freschezza delle fonti.
3. Il deploy parte da solo (`workflow_run` di `data.yml`): verificare che
   pubblichi dallo snapshot (meta `dcl:snapshot` uguale allo SHA).
4. Le esecuzioni successive sono incrementali dalla base.

## Invalidazione incrementale (R-10)

Rispetto al `source_commit` dell'ultimo snapshot valido: loader cambiati,
file condivisi, dipendenze da `catalog/` e `src/dataset/`, `data_updated`,
`last_run` cambiati nel registry. `catalog` e `themes` sempre.

**Cambio d'anno (M3 di #330).** I loader con `until="last_complete"` o
`last_complete_year()` registrano nell'indice `last_complete_year`. Quando
cambia l'ultimo anno completo (es. dal 1° gennaio 2027) si rigenerano solo
quei loader, anche con sorgenti e `last_run` invariati; se l'output resta
identico l'origine (`produced_at`, `reused_from`) si conserva ma l'anno si
aggiorna, così il giorno dopo non si rigenerano di nuovo. Le schede lo fanno
già tramite il fingerprint di `build_cards.py`.

## Refresh completo

Solo manuale (`full_refresh`), al massimo una volta alla settimana, o al
cambio di un contratto condiviso o al bootstrap (SNAPSHOTS.md §4.3).

## Retention

Cronologia conservata, pubblicazione solo fast-forward, nessun force push.
Dopo un push riuscito `data.yml` misura la dimensione del repository e avvisa
oltre 1 GB: superata la soglia si valuta il passaggio agli asset di Release
(decisione, non automatica). Il monitoraggio non è bloccante: un suo errore
compare nel riepilogo ma non cambia l'esito di una pubblicazione riuscita,
quindi non ferma il job sito. Il riepilogo legge lo SHA effettivamente
pubblicato e distingue pubblicazione riuscita, non avvenuta (con il motivo) e
monitoraggio. Rollback: revert del commit dei workflow; il
branch `snapshots` resta intatto.

## Versioni npm bloccate (R-11)

`npm-pins.json` contiene:

- `packages`: la versione esatta di ogni pacchetto che Framework risolve al
  build (import espliciti e impliciti, dipendenze dirette e indirette,
  librerie del bundle del client);
- `integrity`: lo sha256 dei byte scaricati da jsDelivr per ogni file.

Tre controlli, nessun ripiego:

1. `npm-pins.mjs seed` **svuota** la cartella npm di Framework
   (`src/.observablehq/cache/_npm`: cache delle **dipendenze npm**, separata
   dalla cache dei **dati**, che il build da snapshot non usa) e vi dichiara
   solo le versioni bloccate, come cartelle vuote: ogni build da snapshot
   parte da una cache npm pulita e nessun byte di build precedenti viene
   riusato senza verifica;
2. `scripts/npm-guard.mjs`, caricata con `node --import` prima di Framework,
   vieta ogni richiesta al registro npm (anche quando restituirebbe la
   versione bloccata: è comunque una risoluzione flottante, come
   `npm:d3-array@latest`), ogni download da jsDelivr diverso dalla versione
   bloccata e ogni altro host (la telemetria del CLI è spenta), e verifica lo
   sha256 dei byte scaricati; una violazione fa uscire il build con codice 1
   anche se Framework intercetta l'errore;
3. `npm-pins.mjs verify` controlla dopo il build le versioni risolte e quelle
   copiate in `dist/_npm`.

Limiti effettivi: la guardia vale per `npm run build` (non per `dev` e
`preview`, che risolvono al caricamento delle pagine); un import con
specificatore costruito a runtime non passa dal resolver del build e non viene
servito. Ogni build scarica di nuovo i file npm da jsDelivr (circa 600 KB).

Aggiornamento (come una dipendenza, con review), con uno snapshot installato:

```bash
npm run npm-pins:record    # build non bloccato da cartella vuota, riscrive packages e integrity
npm run build              # verifica con la guardia
```

## Comandi

```bash
python scripts/snapshot.py build --out DIR [--base DIR --base-sha SHA] [--full] [--datasets a,b]
python scripts/snapshot.py validate DIR [--stale warn]
node scripts/snapshot-site.mjs install DIR --sha SHA [--stale warn|error] [--mtime EPOCH]
node scripts/snapshot-site.mjs check
node scripts/snapshot-site.mjs stamp dist/observable
node scripts/npm-pins.mjs seed | verify dist/observable | record
```
