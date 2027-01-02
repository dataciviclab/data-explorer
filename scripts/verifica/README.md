# Verifica pagine (Playwright)

Loop di verifica **reale**: carica la pagina in un browser headless, cattura
errori console e riporta cosa è effettivamente renderizzato.

Il rendering di Observable Framework è client-side: `npm run build` non basta
per sapere se una pagina funziona. Questi script verificano il runtime.

## Setup

`playwright` è in `devDependencies`. Il binario Chromium è nel cache locale
Playwright (`~/.cache/ms-playwright/`); se manca: `npx playwright install`.

## Uso

1. Avvia la preview:

   ```bash
   npx observable preview --port 8788
   ```

2. Verifica una pagina:

   ```bash
   node scripts/verifica/verify-page.mjs [/dataset/slug]
   # default: /dataset/entrate-stato
   ```

   Configurabile via env:

   ```bash
   BASE_URL=http://localhost:8788 node scripts/verifica/verify-page.mjs
   CHROME_PATH=/path/to/chrome node scripts/verifica/verify-page.mjs
   ```

## Cosa verifica

- sezioni renderizzate (`[data-section]`: kpi, trend, barrank, choropleth, table)
- conteggio SVG / tabelle / dropdown
- errori console e richieste HTTP >= 400
- primo testo visibile della pagina

Un output pulito ha `NESSUN ERRORE CONSOLE` e le sezioni attese presenti.

## Pagine dei dataset, IT e EN (`npm run verify:datasets`)

Controlla nel browser le pagine unificate (`/catalogo/<slug>`,
`/en/catalog/<slug>`) del sito già costruito. Non ha configurazione per singolo
dataset: gli slug attesi vengono dalla tabella delle rotte (`MIGRATED` in
`src/import/i18n/routes.js`), i valori attesi dalle schede del build. Avvia da sé
il server locale e non usa la rete.

Ogni pagina attesa deve esistere in italiano e in inglese e ricevere le sei
configurazioni (tre larghezze, due temi). Se manca una pagina o una configurazione,
o se il build contiene una pagina non attesa, il comando esce con `2`.

```bash
npm run build                                        # serve dist/observable
npm run verify:datasets                              # tutte le pagine unificate
npm run verify:datasets -- --dataset istat-pil-territoriale --lingua it
```

| Opzione | Effetto |
| --- | --- |
| `--dataset a,b` | solo questi slug |
| `--lingua it` o `en` | una lingua sola (senza confronto di parità) |
| `--dist DIR` | altro build |
| `--out DIR` | cartella del report, predefinita `test-results/schede` |
| `--parallelo N` | pagine insieme, predefinito 2; con poca memoria 1 |
| `--senza-schermate` | nessuno screenshot |

Per ogni pagina, a 375, 768 e 1440 px, in chiaro e scuro: errori JavaScript,
risposte non riuscite, richieste esterne, scorrimento orizzontale e axe, prima
nella vista iniziale e poi con le tabelle aperte; lo scorrimento anche a 320 px.
In ogni configurazione anche la visibilità dei contenuti, descritta sotto. Una volta
per pagina, per ogni anno del selettore:

- indicatori e tabelle equivalenti uguali alla scheda: valori, unità di misura,
  intestazioni, anni, posizioni in classifica, valori e quote delle composizioni;
- titoli con il periodo dei dati mostrati e didascalie uguali ai titoli;
- numeri scritti per intero come prevede il formato nella lingua della pagina:
  separatori ripetuti o dell'altra lingua sono un errore;
- grafici, fonte e licenza sotto ogni blocco, collegamento alla fonte,
  selettore della lingua.

Una volta per dataset: parità IT/EN, testi inglesi mancanti, rimandi delle
vecchie rotte, link interni.

### Che cosa deve vedersi

Un solo criterio (`vista.mjs`) per grafici, indicatori, tabelle e testi della testata e
del corpo della pagina: ogni contenuto deve disegnare **pixel propri**. Il controllo
spegne il contenuto e confronta due schermate: se nel suo riquadro non cambia nulla, non
si vede, comunque sia stato nascosto. Si spengono insieme solo contenuti che non si
toccano, così una cella vuota non passa grazie a quella vicina. Gli stili servono a dire
il motivo e a scartare ciò che è quasi trasparente. Ciò che sta in un riquadro che scorre
si prova dopo averlo portato in vista.

Si parte da ciò che la scheda prevede, e ogni testo si controlla da solo.

- **Obbligatori**: titolo e sommario della pagina, fonte, licenza, metadati, avvisi,
  note, selettore dell'anno, titoli, piè, indicatori, grafici con le loro etichette e,
  nei blocchi senza grafico, ogni intestazione e ogni cella della tabella. Devono
  vedersi e nessuna eccezione vale per loro: marcati come nascosti, anche solo con
  `aria-hidden`, sono un errore.
- **Grafici**: contano i segni dei dati (barre, punti, linee, aree), almeno quanti ne
  prevede la scheda. La barra di uno zero non si vede e non si conta: una classifica
  tutta a zero può avere i soli assi. La tabella equivalente non sostituisce un grafico.
- **Nascosti di proposito**, in un elenco chiuso (`DI_PROPOSITO`): il titolo della
  tabella delle colonne, quello della tabella delle regioni e «non indicato», per gli
  screen reader; i gradi del reticolo della mappa; riquadri `details`
  chiusi; la copertura di un altro anno; il titolo ripetuto nel corpo
  delle pagine `/schede/`, già nella testata; i pannelli delle schede non selezionate; i
  segni `aria-hidden` senza lettere né cifre. Un testo nuovo per soli screen reader va
  aggiunto all'elenco: finché manca, il controllo dà errore.
- **Ogni altro testo** deve vedersi.

Lo stesso controllo si ripete con le tabelle equivalenti aperte, in tutte le
configurazioni, e una volta per ogni altro anno, a 1440 px in chiaro.

#### Che cosa è garantito

Il controllo dà errore se un contenuto obbligatorio, anche uno solo, in quelle viste:

- manca, è vuoto o è marcato come nascosto;
- non disegna nulla: `display`, `visibility`, `opacity`, `hidden`, ritaglio proprio o di
  un antenato (`overflow`, `clip`, `clip-path`, maschere), dimensioni nulle,
  `content-visibility`, posizione fuori dalla pagina, filtri, colore dello sfondo,
  un altro elemento sopra;
- è ridotto a una traccia: meno di 4 px in altezza, o meno di metà della larghezza di
  una sua riga.

Per i grafici i primi due punti valgono per ogni barra, punto, linea e area; il terzo solo
per i testi. Le etichette di assi o legenda devono esserci: il titolo da solo non basta.

#### Che cosa resta fuori, per scelta

- Contenuti coperti o tagliati solo in parte, oltre metà della riga visibile.
- Leggibilità: contrasto (lo controlla axe), sfocature, deformazioni, caratteri piccoli
  ma sopra i 4 px.
- Posizione e grandezza dei segni di un grafico. Un segno con un lato sotto i 4 px,
  come le aree più piccole di una mappa, o coperto da uno con gli stessi valori, non deve
  lasciare una traccia propria.
- Testo generato dal CSS, immagini e icone.
- Stati che chiedono un'azione: suggerimenti al passaggio del mouse, riquadri chiusi,
  tabelle equivalenti negli altri anni, stampa.
- Larghezze diverse dalle tre, altri browser, ingrandimento.
- Menu e piè di pagina del sito.

I valori dei grafici si confrontano nella tabella equivalente, che ogni blocco deve
avere. Nelle mappe NUTS 3 i nomi delle aree non si confrontano, perché la scheda ha solo
i codici.

I test di visibilità (`npm test`) usano un browser. Risultano saltati solo se sul
computer non ce n'è uno: un avvio fallito, un timeout, un permesso negato o un
`CHROME_PATH` errato fanno fallire la suite.

Gli slug che hanno ancora solo `/schede/<slug>` sono fuori dal controllo senza
opzioni, e il report li elenca. Con `--dataset` ricevono le stesse sei
configurazioni e, all'anno di apertura, il confronto di nome, titoli, indicatori,
classifiche in tabella, fonte e licenza. Lì serie, mappe, composizioni e barre non
hanno una tabella: si controlla solo che i grafici siano visibili.

Uscita: `0` verde, `1` errori nelle pagine, `2` controllo non completato (mai
verde; il report di un'esecuzione precedente viene tolto). In `--out`:
`report.md`, `report.json`, gli screenshot e una `tavola_<slug>.html` con tutte le
varianti affiancate.

Le attese stanno in `attese.mjs` e non importano il codice che genera la pagina.
Un nuovo tipo di blocco o di formato va aggiunto lì: finché manca, il controllo dà
errore.

Browser: se `CHROME_PATH` è impostata vale sempre, e un percorso sbagliato fa uscire
con `2`. Se manca si usa il percorso storico in `browser.js`, quando esiste;
altrimenti il Chromium installato con `npx playwright install`.

Restano alla revisione umana i contenuti, le note, la traduzione, il giudizio
grafico e la prova con il lettore di schermo.
