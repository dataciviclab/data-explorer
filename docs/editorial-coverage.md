# Copertura editoriale automatica: contratto operativo

Issue: #372. Script: `scripts/editorial_coverage.py`. Workflow: `.github/workflows/editorial-coverage.yml`. Baseline: `docs/editorial-coverage-baseline.json`.

## Cosa fa

Ogni giorno alle 07:30 UTC confronta il catalogo corrente con una baseline congelata e prepara al massimo 5 richieste `follow-up: pagina e tema per <slug>` per i dataset pubblicati senza pagina, nuovi o appena pubblicati rispetto alla baseline. I dataset nuovi non ancora pubblicati compaiono solo nel riepilogo. Le richieste vengono deduplicate contro tutte le issue del repository, aperte e chiuse.

**La v1 è solo dry-run.** Il piano finisce nello step summary e nell'artifact `editorial-coverage-plan` (90 giorni). Nessuna issue viene creata: il workflow non ha permessi di scrittura e non passa mai `--apply`. Abilitare le scritture richiede un GO separato e una PR distinta.

## Fasi

| Comando | Ingressi | Uscita | Rete |
|---|---|---|---|
| `fetch-issues` | repository | `issues.json` (con `complete`) | sì, sola lettura |
| `detect` | `catalog.json`, baseline, SHA di `context` ACB prima e dopo | `findings.json` | no |
| `plan` | `findings.json`, `issues.json`, `include_slugs` | `plan.json`, riepilogo Markdown | no |
| `publish` | `plan.json` | `results.json`; crea issue solo con `--apply` | solo con `--apply` |
| `check` | `plan.json`, `results.json` | codice di uscita 1 se il piano è bloccato | no |
| `freeze-baseline` | `catalog.json` | baseline | no |

Lo stesso workflow verifica i link alle pipeline (`check-pipeline-links.mjs --remote`, mappa in `catalog/pipelines.json`): legge i `dataset.yml` pubblici e confronta il repository con `registry_source`. Non blocca mai il piano: i link rotti (404, 410) sono avvisi; timeout, limiti di GitHub ed errori 5xx sono riportati a parte come non verificati.

Il catalogo viene dal loader del sito, `python3 src/data/catalog.json.py`, cioè da `build_catalog()`. Nessuna logica di catalogo è duplicata.

Esecuzione locale in dry-run (serve `lab-connectors` come per i loader):

```bash
mkdir -p /tmp/ec
acb=https://github.com/dataciviclab/agent-context-builder.git
before=$(git ls-remote "$acb" refs/heads/context | cut -f1)
# Senza cache: il loader deve leggere l'indice da remoto.
rm -f src/.observablehq/cache/data/topic_index.json
python3 src/data/catalog.json.py > /tmp/ec/catalog.json
after=$(git ls-remote "$acb" refs/heads/context | cut -f1)
GITHUB_TOKEN=$(gh auth token) python3 scripts/editorial_coverage.py fetch-issues --repo dataciviclab/data-explorer --out /tmp/ec/issues.json
python3 scripts/editorial_coverage.py detect --catalog /tmp/ec/catalog.json --baseline docs/editorial-coverage-baseline.json \
  --out /tmp/ec/findings.json --acb-sha-before "$before" --acb-sha-after "$after" --source-commit "$(git rev-parse HEAD)"
python3 scripts/editorial_coverage.py plan --findings /tmp/ec/findings.json --issues /tmp/ec/issues.json \
  --out /tmp/ec/plan.json --summary /tmp/ec/summary.md
```

## Identità dei dataset

- La chiave primaria è lo slug canonico, cioè il campo `slug` di `catalog.json`.
- Gli alias servono solo a riconoscere le issue storiche: sono gli `url_slug` del catalogo e della baseline, più lo slug stesso. Nessuna normalizzazione euristica decide da sola.
- Se un alias punta a due slug canonici, la run si blocca.
- Un riferimento storico non risolto che, normalizzato (`-` → `_`), coincide con un candidato blocca la run. Se coincide con un dataset che non è candidato, finisce tra gli «alias storici da verificare» del riepilogo e non blocca.

## Classi e precedenza

Una sola classe per slug. Le regole si valutano in quest'ordine e vince la prima che vale:

| Ordine | Classe | Condizione | Esito |
|---|---|---|---|
| 1 | E | slug solo nella baseline | avviso |
| 2 | D | nella baseline `has_page`, ora no | avviso (prevale su B) |
| 3 | coperto | `has_page` | solo totali |
| 4 | B | `published` senza pagina, e lo slug è nuovo oppure nella baseline non era in questo stato | candidato |
| 5 | A | slug nuovo, non pubblicato, senza pagina né scheda | solo riepilogo |
| 6 | nuovo, non candidato | slug nuovo, non pubblicato, con sola scheda | solo riepilogo |
| 7 | C | resto della baseline senza pagina | backlog, mai issue automatiche |

Solo la classe B genera richieste automatiche. Un dataset di classe A resta nel riepilogo, tra i «Nuovi, non ancora pubblicati», finché non viene pubblicato: se a quel punto ha una pagina è coperto, altrimenti passa in B e la richiesta parte.

## Baseline e stato precedente

La baseline è congelata con `freeze-baseline` e cambia solo con una PR. Il workflow non la scrive.

La v1 non ha memoria tra le run: lo stato precedente non esiste e l'unica traccia sono le issue. Ne derivano questi limiti:

- ogni transizione è misurata solo rispetto alla baseline;
- una regressione (D) ricompare a ogni run finché la pagina non torna o la baseline non viene aggiornata;
- un dataset nuovo che ottiene una pagina e poi la perde non è una regressione: rientra in A o B e, se torna candidato, è coperto dalla deduplica;
- uno stato che cambia e torna come prima tra due run non lascia traccia;
- una rinomina in ACB appare come E (vecchio slug) più A (nuovo slug).

Uno stato precedente sarebbe un sistema di memoria nuovo e richiede un'approvazione separata.

## Qualità degli input

Ogni controllo che fallisce porta il piano in stato `blocked`, senza voci pubblicabili, e il job diventa rosso anche in dry-run.

- Catalogo: campi obbligatori e tipi, `page_url` coerente con `has_page` e `has_card`, `slug` e `url_slug` unici.
- Completezza: il catalogo ha almeno il 95% dei dataset della baseline. È una guardia euristica contro un indice ACB parziale, non una misura di qualità. Slug mancanti e variazioni per repository compaiono comunque nel riepilogo.
- Freschezza: `updated_at` del catalogo, cioè il `generated_at` di `topic_index.json` senza fuso e quindi trattato come UTC, non più vecchio di 48 ore. La soglia è provvisoria e conservativa per tutto il dry-run.
- **La freschezza dell'indice non è l'ultima esecuzione riuscita di ACB.** La v1 misura solo l'età del file che legge. Non verifica l'esito dell'ultima run di `build-context.yml`: una run fallita lascia l'indice precedente, che resta «fresco» fino a 48 ore. Il cron di ACB è ogni 6 ore, ma tra il 12 e il 15/12/2026 le run pianificate sono partite a intervalli fino a circa 21 ore.
- Stabilità: lo SHA del branch `context` di ACB si legge prima e dopo la generazione del catalogo, e deve essere lo stesso.
- Baseline: schema, voci ordinate e uniche.
- Issue: la lettura è completa solo se ogni pagina risponde 200 con una lista e l'ultima non ha `next`.

## Deduplica

Una sola richiesta per slug canonico per tutta la vita del dataset. Si confronta con tutte le issue, aperte e chiuse con qualunque motivo, riconoscendole da:

- il marcatore `<!-- dcl:editorial-coverage v=1 slug=<slug> kind=<A|B> -->`;
- il titolo storico `follow-up: pagina e tema per <riferimento>`;
- per le issue aggregate storiche («per N nuovi dataset»), le righe della checklist, selezionate e non (`- [ ]`, `- [x]`).

Una issue chiusa non viene mai riaperta. Se il dataset è ancora senza pagina, compare tra le «chiuse ma non coperte» del piano.

## Limite

- Al massimo 5 richieste per run, ordinate per slug canonico (non esiste una data affidabile di prima comparsa). Le altre sono «rinviate» alla run successiva.
- `include_slugs` accetta al massimo 5 slug del catalogo senza pagina, passa per la stessa deduplica e rientra nello stesso tetto. È l'eccezione manuale: può sollevare anche un dataset di classe A o del backlog. Nel piano una voce di tipo A è valida solo se arriva da `include_slugs`: `publish` blocca una voce A automatica. Nel riepilogo lo slug è segnato come selezionato a mano. Uno slug sconosciuto, coperto, in regressione o uscito dal catalogo blocca la run.

## Pubblicazione (dopo il GO sulle scritture)

`publish --apply` rilegge tutte le issue prima di ogni creazione e fa una sola POST per voce, senza retry. Dopo il 201 rilegge la issue e verifica il marcatore. Un esito incerto (timeout, errore di rete, 5xx, 201 senza numero, marcatore non verificato) ferma subito la run. La run successiva ritrova la issue dal marcatore, se era stata creata. Gli esiti vanno in `results.json`. Nella v1 questo percorso è coperto solo da test con client finti.

## Compatibilità con ACB

ACB marca come automatiche, e quindi non azionabili, le issue il cui titolo corrisponde a `^follow-up:.*pagina e tema per` (`agent-context-builder/src/agent_context_builder/github.py:17`). I titoli generati rispettano il pattern, e un test lo verifica.

## Aggiornare la baseline

```bash
acb=https://github.com/dataciviclab/agent-context-builder.git
before=$(git ls-remote "$acb" refs/heads/context | cut -f1)
rm -f src/.observablehq/cache/data/topic_index.json
python3 src/data/catalog.json.py > /tmp/ec/catalog.json
after=$(git ls-remote "$acb" refs/heads/context | cut -f1)
[ -n "$before" ] && [ "$before" = "$after" ] || { echo "indice ACB cambiato o SHA assente: ripetere"; exit 1; }
python3 scripts/editorial_coverage.py freeze-baseline --catalog /tmp/ec/catalog.json \
  --out docs/editorial-coverage-baseline.json --acb-sha "$after" --source-commit "$(git rev-parse HEAD)"
```

Va fatto in una PR dedicata, con il diff della baseline in review. Un dataset per riga rende il diff leggibile.
