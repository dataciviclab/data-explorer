---
title: Chi siamo
head: '<meta name="description" content="Chi c''è dietro DataCivicLab e come funziona: principi, team e modo di lavorare.">'
toc: false
---

```js
import {teamGrid} from "./import/team.js";
const team = await FileAttachment("./data/team.json").json();
```

# Chi siamo

DataCivicLab è uno spazio civico aperto. Raccogliamo domande sui dati pubblici italiani e cerchiamo di rispondere con dati verificabili, pipeline riproducibili e strumenti aperti.

## Principi

<div class="dcl-principi">
<div>

### Dati al ritmo giusto

Lavoriamo al ritmo che i dati permettono, non più veloce. La qualità conta più della velocità.

</div>
<div>

### Pubblico per default

Tutto è aperto: codice, dati, discussioni, decisioni. Il lavoro del Lab è verificabile da chiunque.

</div>
<div>

### Senza barriere

Non servono competenze tecniche per partecipare. Le domande civiche sono il punto di ingresso.

</div>
<div>

### Domande, non solo dati

I dati non parlano da soli: servono domande, metodo e contesto per trasformarli in conoscenza.

</div>
</div>

## Il team

```js
display(teamGrid({html, team}));
```

I ruoli indicati sono quelli operativi sul team GitHub dell'organizzazione, non qualifiche professionali. Foto e profili completi saranno aggiunti solo con il consenso delle persone interessate; fino ad allora si mostrano le iniziali.

## Come lavoriamo

- [Modello di governance](/metodo/documentazione/governance-model): ruoli e decisioni.
- [Flusso dataset / progetto](/metodo/documentazione/dataset-project-flow): come una domanda diventa dati pubblici.
- [Metodo](/metodo/): standard e documentazione tecnica.

## Come partecipare

Il modo più semplice è aprire una [Discussion](https://github.com/orgs/dataciviclab/discussions/new?category=Domanda) con la tua domanda civica, oppure usare la pagina [Contatti](/contatti). Per i dettagli: [Come contribuire](/metodo/documentazione/come-contribuire) e la pagina [Community](/community).

## Licenza

I dati e il codice del Lab sono rilasciati sotto licenze aperte. Vedi il [LICENSE del repository](https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE); per i dati vale la licenza indicata in ogni scheda dataset.

<p class="dcl-attribution"><small>Testi dei principi e delle sezioni “Come partecipare” e “Licenza” tratti da <a href="https://github.com/dataciviclab/dataciviclab/blob/main/src/pages/chi-siamo.astro">dataciviclab/dataciviclab · chi-siamo</a>.</small></p>
