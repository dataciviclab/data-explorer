---
title: Contatti e domanda civica
head: '<meta name="description" content="Canali ufficiali di DataCivicLab e modulo per preparare una domanda civica da aprire come Discussion.">'
toc: false
---

# Contatti e domanda civica

DataCivicLab lavora in pubblico: il canale principale per proporre una domanda, una fonte o una collaborazione è una [Discussion su GitHub](https://github.com/orgs/dataciviclab/discussions). Non c'è al momento un indirizzo email ufficiale.

## Canali ufficiali

- [GitHub Discussions](https://github.com/orgs/dataciviclab/discussions): canale principale, categoria “Domanda”.
- [Discord](https://discord.gg/rAHpuTrYK3): scambio veloce con la community.
- [LinkedIn](https://www.linkedin.com/company/dataciviclab/): aggiornamenti pubblici.
- [Open Board](https://github.com/orgs/dataciviclab/projects/5): lavoro in corso.

## Prepara la tua domanda civica

Compila i campi: il testo si aggiorna e puoi aprirlo come nuova Discussion nella categoria “Domanda”. Nulla viene inviato da questa pagina.

```js
const titolo = view(Inputs.text({label: "Titolo della domanda", placeholder: "Es. Quanto si spende per…?", width: 560}));
const territorio = view(Inputs.text({label: "Ambito / territorio", placeholder: "Italia / da precisare", width: 560}));
const fonti = view(Inputs.text({label: "Fonti ipotizzate", placeholder: "Se le conosci", width: 560}));
const contesto = view(Inputs.textarea({label: "Contesto e rilevanza pubblica", placeholder: "Cosa non sappiamo oggi e perché chiarirlo con dati pubblici è utile", rows: 4, width: 560}));
```

```js
const testo = [
  `## ${titolo.trim() || "[Titolo della domanda civica]"}`,
  "",
  `- **Ambito / territorio:** ${territorio.trim() || "Italia / da precisare"}`,
  `- **Fonti ipotizzate:** ${fonti.trim() || "Da verificare in fase di scouting"}`,
  "- **Categoria GitHub Discussions:** Domanda",
  "",
  "### Contesto e rilevanza pubblica",
  contesto.trim() || "Descrivi cosa non sappiamo oggi e perché chiarirlo con dati pubblici è utile."
].join("\n");
const MIN_TITOLO = 10;
const errori = [];
if (titolo.trim().length < MIN_TITOLO) errori.push(`Il titolo deve avere almeno ${MIN_TITOLO} caratteri.`);
if (contesto.trim().length === 0) errori.push("Descrivi il contesto e la rilevanza pubblica.");
const valido = errori.length === 0;
const URL_MAX = 6000; // oltre questa lunghezza il link precompilato non e' affidabile
const url = `https://github.com/orgs/dataciviclab/discussions/new?category=Domanda&title=${encodeURIComponent(titolo.trim())}&body=${encodeURIComponent(testo)}`;
display(html`<pre class="dcl-preview">${testo}</pre>`);
const linkOk = valido && url.length <= URL_MAX;
display(valido
  ? html`<p class="dcl-validazione" role="status">${linkOk ? "Pronto: puoi aprire la Discussion o copiare il testo." : "Testo troppo lungo per il link precompilato: usa \u201cCopia il testo\u201d e incollalo in una nuova Discussion."}</p>`
  : html`<ul class="dcl-validazione" role="alert">${errori.map((e) => html`<li>${e}</li>`)}</ul>`);
const apri = html`<a class="dcl-cta" href="${url}" rel="noopener" aria-disabled="${!linkOk}" target="_blank">Apri come Discussion su GitHub</a>`;
if (!linkOk) apri.removeAttribute("href");
const copia = html`<button type="button" disabled=${!valido}>Copia il testo</button>`;
copia.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(testo);
    copia.textContent = "Testo copiato";
  } catch {
    copia.textContent = "Copia non riuscita: seleziona il testo sopra";
  }
});
display(html`<p>${apri} · ${copia}</p>`);
```

Se la Discussion si apre senza i campi precompilati, incolla il testo copiato: richiede un account GitHub.
