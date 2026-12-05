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
job, e lo dichiara in `_snapshot.json`, nel `<meta name="dcl:snapshot">` di
ogni pagina e nel footer («Snapshot dei dati» con lo SHA breve e il link al
commit di `snapshots`).

## Comandi locali

| Comando | Dati | Prerequisiti |
|---|---|---|
| `npm run build`, `npm run dev`, `npm run preview` (predefiniti) | snapshot installato in `src/data/` | snapshot installato (sotto); nessun Python, nessun loader |
| `npm run build:loaders`, `npm run dev:loaders` (transizione) | loader Python e generatori, come il deploy attuale | `pip install -r requirements.txt`, accesso ai parquet; `PYTHON3` se `python3` non esiste (Windows: `PYTHON3=python`) |

Le varianti `:loaders` restano finché `deploy.yml` non passa allo snapshot
(cutover, SNAPSHOTS.md §9); poi si tolgono insieme a `ensure-cards` ed
`ensure-projects`.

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
   l'output di ogni loader, `cards.json`, `projects.json`, le pagine progetto e
   l'installazione registrata (`.snapshot/installed.json`, da cui vengono lo
   SHA del footer e dei `<meta>`).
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
e non fa avanzare `last_run`. La freschezza operativa si ricostruisce dallo
snapshot stesso, qualunque workflow costruisca il sito: il job sito avvisa
(`::warning::`) se una fonte o `last_run.at` supera 26 h.

## Bootstrap (prima esecuzione)

Finché `snapshots` non esiste:

- `site-from-snapshot.yml` fallisce con «nessuno snapshot pubblicato»;
- `data.yml` rifiuta ogni esecuzione tranne quella **manuale con
  `full_refresh`** (`snapshot.py build` senza base esige `--full`);
- prima del bootstrap va mergiato l'emendamento dello schema dell'indice in
  lab-ops (`last_run`, `validation.validated_at`, `files[].last_complete_year`). Le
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
bundle del client). È la cache delle **dipendenze npm** di Framework
(`src/.observablehq/cache/_npm`), concettualmente separata dalla cache dei
**dati** (`src/.observablehq/cache/data`, che il build da snapshot non usa):
`seed` vi dichiara solo le versioni bloccate prima del build, `verify` fa
fallire il build se Framework ha risolto qualunque altra versione (pin
mancante, intervallo non soddisfatto, pacchetto nuovo), senza ripieghi. Per aggiornarle (come un aggiornamento di dipendenze, con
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
node scripts/snapshot-site.mjs stamp dist/observable
node scripts/npm-pins.mjs seed | verify dist/observable | update
```
