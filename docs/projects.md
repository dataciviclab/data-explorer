# Progetti — modello e flusso

Stato: **sperimentale**, branch locale. Le pagine progetto sono additive: il hub
(`dataciviclab.org`) resta la superficie editoriale finché non si decide il
contrario; `/dataset/*` e `/schede/*` non cambiano.

## Perché esiste

Il hub ha 36 schede progetto scritte a mano, una per repo, con i numeri nel
frontmatter. Il catalogo sa già quasi tutto: quanti dataset, quali pubblicati,
quante righe, che periodo, quali fonti. Questo modello lo deriva, e lascia a
mano solo ciò che il catalogo non può sapere.

```
ACB topic_index v8 (repos, by_repo, datasets, analyses_by_dataset)
              │
   src/data/_projects.py        (puro: filtra ruoli, applica override)
              │
   scripts/build_projects.py    (scrive gli artefatti)
       ├── src/data/projects.json     dati (gitignored)
       └── src/progetti/<slug>.md     titolo/meta/prosa (gitignored)
              │
   build OF → /progetti/ + /progetti/<slug>
              │
   src/import/project-page.js   KPI, tabella dataset, schede collegate
```

## La regola

Un progetto = un repo del Lab con `role: dati`. I repo `infra`, `editoriale` e
`osservatorio` non entrano (restano nell'ecosistema, non nei progetti civici).

Il file editoriale è opzionale e minimo, come `catalog/cards/*.yml`:

```yaml
# catalog/projects/open-siope.yml
repo: open-siope            # obbligatorio, default = nome file
name: "La spesa pubblica italiana"
description: "..."          # override; default = description GitHub
hook: "..."                 # una frase, mostrata sotto il titolo
featured: true
site: "https://..."         # link esterno, opzionale
include: true               # include un repo non-dati (raro)
exclude: true               # esclude un repo dati (es. contenitori)
```

Se il file manca, la pagina nasce lo stesso: nome = slug del repo,
descrizione = quella di GitHub.

## Cosa è statico e cosa no

- **Statico nel `.md`**: `title`, meta description/Open Graph, nome, prosa,
  link al repo. Le route dinamiche di OF condividono il titolo del template,
  quindi le pagine sono generate come file — non è un `.md` scritto a mano.
- **A runtime**: KPI, tabella dataset, schede collegate. Sono calcolati da
  `projects.json` + `catalog.json`, come nelle pagine dataset.

## Comandi

```bash
npm run projects        # rigenera projects.json + src/progetti/*.md
npm run projects:dry    # mostra il piano senza scrivere
npm run dev             # ensure-projects lo fa partire se gli artefatti mancano
```

## Limiti noti

- `src/progetti/index.md` è l'unico file scritto a mano; le altre pagine sono
  generate e gitignored.
- Un dataset senza pagina né scheda compare in tabella con lo stato
  "in incubazione" e nessun link: è trasparenza, non un errore.
- Il link dinamico va costruito con `html\`<a>\``: la sintassi markdown
  `[testo](${var})` non passa la validazione dei link di OF.
