/**
 * Test di `scripts/inject-head.mjs`.
 *
 * Proteggono la regressione di portabilità trovata in review: su Windows il
 * controllo "sono il main?" basato su `file://` + path non combaciava, lo
 * script usciva 0 e **non iniettava nulla** (0/124 pagine).
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { fontFaces, inject, missingParts } from "../scripts/inject-head.mjs";

const PAGINA = (head = "") =>
  `<!doctype html><html><head><title>x</title>${head}</head><body>ok</body></html>`;

describe("inject()", () => {
  it("inietta font e favicon in una pagina con head completo", () => {
    const { html, aggiunte } = inject(PAGINA());
    assert.deepEqual(aggiunte.sort(), ["favicon", "favicon-dark", "fonts"]);
    assert.ok(html.includes("IBM Plex Sans"));
    assert.ok(html.includes('href="/favicon.svg"'));
    assert.ok(html.includes('href="/favicon-dark.svg"'));
    assert.ok(html.indexOf("IBM Plex Sans") < html.indexOf("</head>"));
  });

  it("è idempotente: una seconda passata non cambia niente", () => {
    const primo = inject(PAGINA()).html;
    const secondo = inject(primo);
    assert.deepEqual(secondo.aggiunte, []);
    assert.equal(secondo.html, primo);
  });

  it("completa un head parziale: solo il font 400, senza favicon", () => {
    const parziale = PAGINA('<style>@font-face{font-family:"IBM Plex Sans";font-style:normal;font-weight:400;font-display:swap;src:url("/fonts/ibm-plex-sans-latin-400-normal.woff2") format("woff2")}</style>');
    const { html, aggiunte } = inject(parziale);
    assert.deepEqual(aggiunte.sort(), ["favicon", "favicon-dark", "fonts"]);
    // tutte e cinque le dichiarazioni presenti una volta sola
    for (const peso of [400, 500, 600]) {
      const n = html.split(`font-family:"IBM Plex Sans";font-style:normal;font-weight:${peso}`).length - 1;
      assert.equal(n, 1, `peso ${peso} duplicato`);
    }
    assert.ok(html.includes("IBM Plex Mono"));
  });

  it("preserva i metadata della pagina (description, noindex)", () => {
    const meta = '<meta name="robots" content="noindex"><meta name="description" content="x">';
    const { html } = inject(PAGINA(meta));
    assert.ok(html.includes(meta));
  });

  it("fallisce se manca </head> invece di saltare in silenzio", () => {
    const rotto = "<!doctype html><html><head><title>x</title></html>";
    const esito = inject(rotto);
    assert.ok(esito.errore, "atteso un errore, non un salto");
    assert.equal(esito.html, rotto);
  });

  it("riconosce un head già completo come tale", () => {
    const completo = inject(PAGINA()).html;
    assert.deepEqual(missingParts(completo), []);
  });

  it("le cinque dichiarazioni sono esattamente cinque", () => {
    const facce = fontFaces();
    assert.equal((facce.match(/@font-face/g) || []).length, 5);
  });
});

describe("fail-closed: solo le dichiarazioni attive nel head", () => {
  it("dichiarazioni commentate non contano: vengono aggiunte", () => {
    const commentate = PAGINA(`<!-- <style>${fontFaces()}</style>
      <link rel="icon" href="/favicon.svg" type="image/svg+xml">
      <link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)"> -->`);
    const esito = inject(commentate);
    assert.deepEqual(esito.aggiunte.sort(), ["favicon", "favicon-dark", "fonts"]);
    assert.ok(!esito.errore);
  });

  it("dichiarazioni nel body non contano", () => {
    const nelBody = `<!doctype html><html><head><title>x</title></head><body><style>${fontFaces()}</style>
      <link rel="icon" href="/favicon.svg" type="image/svg+xml">
      <link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)"></body></html>`;
    const esito = inject(nelBody);
    assert.deepEqual(esito.aggiunte.sort(), ["favicon", "favicon-dark", "fonts"]);
    // le dichiarazioni finiscono nel head, non nel body
    assert.ok(esito.html.indexOf("IBM Plex Sans") < esito.html.indexOf("</head>"));
  });

  it("head con tutte le dichiarazioni ma senza chiusura → errore", () => {
    const rotto = `<!doctype html><html><head><title>x</title><style>${fontFaces()}</style>
      <link rel="icon" href="/favicon.svg" type="image/svg+xml">
      <link rel="icon" href="/favicon-dark.svg" type="image/svg+xml" media="(prefers-color-scheme: dark)"><body>x</body></html>`;
    const esito = inject(rotto);
    assert.ok(esito.errore, "atteso errore: il head non è chiuso");
    assert.equal(esito.html, rotto);
  });
});

describe("parse5: il documento si legge dai nodi effettivi", () => {
  it("un `</head>` dentro un commento non è la chiusura", () => {
    // Il caso che ha fatto fallire la ricerca testuale: la stringa c'è, ma è
    // dentro un commento; l'iniezione deve finire prima del `</head>` vero.
    const pagina = '<!doctype html><html><head><title>x</title><!-- </head> --></head><body>ok</body></html>';
    const esito = inject(pagina);
    assert.ok(!esito.errore, esito.errore);
    const iCommento = esito.html.indexOf("-->");
    const iFont = esito.html.indexOf("IBM Plex Sans");
    // `indexOf` troverebbe quello nel commento: la chiusura vera è l'ultima.
    const iHeadFine = esito.html.lastIndexOf("</head>");
    assert.ok(iFont > iCommento, "iniettato dentro il commento");
    assert.ok(iFont < iHeadFine, "iniettato dopo </head>");
  });

  it("un `<head>` implicito (senza tag) è un errore, non un indovinello", () => {
    const implicito = "<!doctype html><html><title>x</title><body>ok</body></html>";
    const esito = inject(implicito);
    assert.ok(esito.errore, "atteso errore: nessun <head> esplicito");
  });

  it("un commento con `</head>` e head regolare resta idempotente", () => {
    const pagina = inject('<!doctype html><html><head><!-- </head> --></head><body></body></html>').html;
    assert.deepEqual(inject(pagina).aggiunte, []);
  });
});
