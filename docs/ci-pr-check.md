# PR Check: struttura e contributi da fork

Riferimento: U-02, platform-prototype#4 (commenti 7463087012, 7465686231, 7477695374).

## Job

| Job | Cosa fa | Rete |
|---|---|---|
| `classify` | Decide se serve il build di integrazione. Classificatore e allowlist (`.github/ci-offline-allowlist.txt`) vengono presi da `main`, non dalla PR; nel dubbio, build completo. | Solo GitHub |
| `offline` | Preparazione: checkout, Node, Python solo da wheel, `npm ci --ignore-scripts`. Poi, nel namespace senza rete verificato: `npm rebuild --offline`, lint e test. | Preparazione sì; verifiche no |
| `integration` | L'unico job che può leggere GCS, con `DCL_CLIENT_NAME=dcl-data-explorer-pr/<run_id>`. Per una PR da fork fallisce prima del checkout. | Sì, attribuita |

I check obbligatori su `main` (`classify`, `offline`, `integration`, più la review dei code owner su `.github/`) si attivano dopo il merge di questa CI. Un job saltato perché non serve conta come verde (prova T1); un `classify` fallito blocca la PR (prova T3).

`lab-connectors[gcs]` si installa da PyPI come wheel a versione fissata (`==0.22.0`): nessuna dipendenza si costruisce dai sorgenti, e `check-sources` rifiuta ogni URL o percorso. Il rischio «`git+` con rete» non c'è più in data-explorer; resta per gli altri consumer finché non vengono migrati (dataciviclab/lab-connectors#117). L'extra `[gcs]` serve per `signed_url` (google-cloud-storage) sui CLEAN privati.

La firma degli URL CLEAN è controllata dalla variabile repository `DCL_CLEAN_SIGNING` (`off` se assente/vuota, `on` per attivarla in `data.yml` e `pr-check.yml`). Con `off` il workflow resta pubblico anche se `DCL_GCS_SIGNER` è valorizzata e lo step di autenticazione WIF viene saltato; con `on` serve l'autenticazione WIF e la signer `DCL_GCS_SIGNER`.

Con la firma attiva il set di file CLEAN viene preso dal registry (`partitions`): un anno presente nel bucket ma assente dal registry non viene letto né stimato.

## Contributi da fork: percorso temporaneo «PR interna»

Una PR da fork non esegue l'integrazione: il job `integration` fallisce prima del checkout, perché un job saltato varrebbe verde. Avviare a mano la PR Check sullo stesso commit **non** sblocca la PR da fork: i check di quella run non entrano nel rollup della PR (prova T5, commento 7477479799).

Finché non arriva la soluzione definitiva (environment con required reviewers sul job `integration`, attività separata), un maintainer procede così:

1. **Review del diff** della PR da fork, prima di qualsiasi esecuzione con accesso ai dati.
2. **Stessi commit, senza riscriverli**: autore, date e messaggi restano quelli del contributore.
   ```bash
   git fetch origin pull/<n>/head
   git push origin <sha>:refs/heads/fork/pr-<n>
   ```
   `<sha>` è il head SHA della PR da fork. Niente rebase, amend o squash locale.
3. **PR interna** da `fork/pr-<n>` verso `main`. Nel testo:
   - il link alla PR da fork;
   - l'autore originale;
   - lo SHA.

   I check girano come per ogni PR interna, con l'integrazione attribuita.
4. **Review indipendente**: approva il maintainer che **non** ha aperto la PR interna (con CODEOWNERS e due maintainer, è l'altro).
5. **Merge della PR interna.** Il merge è squash, quindi il messaggio deve conservare l'attribuzione: `Co-authored-by: <autore originale> <email del commit>`, che GitHub propone in automatico per gli autori dei commit.
6. **Chiusura della PR da fork**, con un commento che rimanda alla PR interna e allo SHA mergiato.

Se il contributore aggiorna la PR da fork, si ripete dal punto 1 con il nuovo head SHA, sullo stesso branch `fork/pr-<n>`.
