# Snapshot dei dati (U-02): procedure operative

Specifica: lab-ops, `proposals/platform-redesign/docs/SNAPSHOTS.md` (v3). Qui
solo come si usa e come si gestisce la pipeline in questo repository.

> **Stato.** La pipeline non è attiva in produzione. `deploy.yml` resta il
> deploy (percorso con i loader, `npm run build:loaders`) fino al cutover.
> `data.yml` parte solo a mano; esecuzione giornaliera, eventi e cutover
> richiedono i gate della specifica (§9) e l'autorizzazione di Matteo.

## Due pipeline separate

| | Job dati (`data.yml`) | Job sito (`site-from-snapshot.yml`) |
|---|---|---|
| Esegue | loader Python, `build_cards.py`, `build_projects.py` | solo Node: `npm run build` |
| Scrive | branch orfano `snapshots` (fast-forward) | artifact del sito (nessun deploy in fase di verifica) |
| Freschezza | `--stale error`: non pubblica dati stantii | `--stale warn`: avviso, pubblica l'ultimo snapshot valido |
| Permessi | `contents: write` | `contents: read`, `actions: read` |

Il sito consuma **uno SHA** di `snapshots`, risolto una volta all'inizio del
job, e lo dichiara in `_snapshot.json` e nel `<meta name="dcl:snapshot">` di
ogni pagina.

## Build del sito da snapshot

```bash
git fetch origin snapshots
git worktree add --detach ../snapshot <SHA>
node scripts/snapshot-site.mjs install ../snapshot --sha <SHA>   # fail-closed
npm run build                                                     # prebuild: check
node scripts/snapshot-site.mjs stamp dist/observable
```

`npm run build` (e `dev`, `preview`):

1. `prebuild` = `node scripts/snapshot-site.mjs check`: verifica che ci siano
   l'output di ogni loader, `cards.json`, `projects.json` e le pagine progetto.
   Non genera nulla e non esegue Python. Sostituisce **entrambi** gli hook
   `ensure-cards` ed `ensure-projects`; l'impronta `projects.inputs.json` non
   serve e non è nello snapshot.
2. `generate-config.mjs` legge `catalog.json` e `themes.json` da `src/data/`
   (file dello snapshot), mai da `src/.observablehq/cache` né dai loader, e
   scrive `interpreters: { ".py": null }`.
3. `npm-pins.mjs seed` / `verify`: import `npm:` alle versioni di
   `npm-pins.json` (R-11).

Qualunque artefatto mancante, incompleto, alterato o non validato ferma il
build con codice 1. Il job di verifica gira con `PYTHON3=false`.

Il file installato porta come data di modifica il `produced_at` dell'indice:
lo stesso snapshot produce lo stesso sito in job diversi.

Sviluppo locale senza snapshot: `npm run dev:loaders` / `npm run build:loaders`
(percorso attuale, con `ensure-cards`/`ensure-projects` e i loader).

## Tre date, mai confuse

| Campo | Dove | Significato |
|---|---|---|
| `generated_at` | `index.json`, `_snapshot.json` | quando il job dati ha pubblicato **questi dati**. Non cambia se una run trova i dati invariati |
| `source_updated_at` | `inputs[]`, `<meta name="dcl:data-updated">` | quando la fonte a monte (ACB) è cambiata: è la freschezza mostrata |
| `last_data_run` | `_snapshot.json` | ultima esecuzione **riuscita** del job dati (`run_id`, `completed_at`, `outcome`: `published` o `unchanged`) |

Una run riuscita a dati invariati non crea commit su `snapshots` (un indice
che cambia da solo non è un dato nuovo): aggiorna la freschezza operativa
perché il job sito parte comunque (`workflow_run`) e la registra.

## Bootstrap (prima esecuzione)

Finché `snapshots` non esiste:

- `site-from-snapshot.yml` fallisce con «nessuno snapshot pubblicato»;
- `data.yml` rifiuta ogni esecuzione tranne quella **manuale con
  `full_refresh`** (`snapshot.py build` senza base esige `--full`). Le
  esecuzioni pianificate o su evento non avviano mai un refresh completo.

Procedura (solo con autorizzazione di Matteo, egress fino a ~9,1 GB):

1. Actions → «Data snapshot (U-02)» → Run workflow su `main`, `full_refresh` = true.
2. Verificare nel riepilogo: snapshot pubblicato, numero di file, freschezza delle fonti.
3. Il job sito parte da solo (`workflow_run`): verificare l'artifact
   `site-from-snapshot` e il job `broken-loader` (R-01).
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
`data.yml` misura la dimensione del repository a ogni run e avvisa oltre
1 GB: superata la soglia si valuta il passaggio agli asset di Release
(decisione, non automatica). Rollback: revert del commit dei workflow; il
branch `snapshots` resta intatto.

## Versioni npm bloccate (R-11)

`npm-pins.json` elenca le versioni esatte di tutti i pacchetti che Framework
risolve al build (import espliciti e impliciti, dipendenze, librerie del
bundle del client). Per aggiornarle (come un aggiornamento di dipendenze, con
review):

```bash
rm -rf src/.observablehq/cache/_npm
npm run build:loaders        # risoluzione non bloccata
npm run npm-pins:update      # riscrive npm-pins.json
npm run build                # verifica con le nuove versioni
```

## Comandi

```bash
python scripts/snapshot.py build --out DIR [--base DIR --base-sha SHA] [--full] [--datasets a,b]
python scripts/snapshot.py validate DIR [--stale warn]
node scripts/snapshot-site.mjs install DIR --sha SHA [--stale warn|error]
node scripts/snapshot-site.mjs check
node scripts/snapshot-site.mjs stamp dist/observable [--run-id N --run-at ISO]
```
