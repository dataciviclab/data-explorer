/**
 * Avviso sulla licenza chiudibile e testata senza badge (FU-BANNER-LICENZA).
 * Stesso comportamento nella cornice di dashboard e schede e nella pagina del
 * dataset, che usano lo stesso modulo.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";

import { SHELL_SCRIPT, renderFrameAside, renderFrameBand, renderShellHeader } from "../scripts/shell.mjs";
import { buildFrames } from "../scripts/frames.mjs";
import { NOTICE_HEAD_SCRIPT, NOTICE_STORE } from "../src/import/licence-notice.js";
import { renderDatasetPage } from "../src/import/pages/dataset-page.js";

const card = (over = {}) => ({
  slug: "eurostat_crime_nuts3", url_slug: "prova-x", name: "Prova", published: true, period: { start: 2020, end: 2021 }, source: "Fonte", source_url: "https://example.org/x",
  license: "CC BY 4.0", registry_source: "catalogo", source_id: "f", blocks: [], dictionary: [], marts: [], links: { query: "https://example.org/q" }, ...over,
});
const pagina = (locale, over) => {
  const md = renderDatasetPage(locale, { card: card(over), dataset: {}, related: [], snapshotAt: "2026-12-28T00:00:00Z", copertura: [] });
  return md.slice(md.indexOf("<div id="), md.lastIndexOf("</div>") + 6);
};
const catalogo = { updated_at: "2026-12-28", datasets: [{ slug: "prova_x", url_slug: "prova-x", name: "Prova", published: true, has_card: true, period: { start: 2020, end: 2021 }, has_page: true, page_url: "/dataset/prova-x" }] };
const cornici = (license) => buildFrames({ catalog: catalogo, cards: { "prova-x": card({ license }) } });

/** Pagina con shell e memoria del browser; `stato`: contenuto iniziale della memoria. */
function apri(corpo, stato, { senzaMemoria = false } = {}) {
  const dom = new JSDOM(`<!doctype html><html><head></head><body><main id="observablehq-main"><h1>Titolo</h1>${corpo}</main></body></html>`, { url: "https://example.org/", runScripts: "outside-only", pretendToBeVisual: true });
  const { window } = dom;
  if (senzaMemoria) Object.defineProperty(window, "localStorage", { get() { throw new Error("negata"); } });
  else if (stato !== undefined) window.localStorage.setItem(NOTICE_STORE, stato);
  const esegui = (s) => window.eval(s.replace(/^<script>|<\/script>$/g, ""));
  esegui(NOTICE_HEAD_SCRIPT);
  esegui(SHELL_SCRIPT);
  const avviso = window.document.querySelector("[data-dcl-licence]");
  return { window, avviso, chiudi: avviso.querySelector("[data-dcl-notice-close]"), visibile: () => window.getComputedStyle(avviso).display !== "none" };
}

const PAGINE = {
  "pagina del dataset IT": () => pagina("it"),
  "pagina del dataset EN": () => pagina("en"),
  "cornice della dashboard": () => renderFrameBand(cornici("CC BY 4.0")["/dataset/prova-x"]),
  "cornice della scheda": () => renderFrameBand(cornici("CC BY 4.0")["/schede/prova-x"]),
};

describe("chiusura dell'avviso", () => {
  for (const [nome, html] of Object.entries(PAGINE)) {
    it(`${nome}: si chiude, si ricorda, il focus va al titolo`, () => {
      const p = apri(html());
      assert.equal(p.visibile(), true);
      assert.equal(p.chiudi.hidden, false);
      p.chiudi.click();
      assert.equal(p.visibile(), false);
      assert.equal(p.window.document.activeElement.tagName, "H1");
      const salvato = p.window.localStorage.getItem(NOTICE_STORE);
      assert.deepEqual(JSON.parse(salvato), { "prova-x": "declared-cc-by-4-0" });
      assert.equal(apri(html(), salvato).visibile(), false);
    });
  }

  it("riappare se cambia la licenza o il suo stato, non per un altro dataset", () => {
    assert.equal(apri(pagina("it", { license: null }), '{"prova-x":"declared-cc-by-4-0"}').visibile(), true);
    for (const license of ["CC BY-SA 4.0", "CC BY 3.0", "IODL 2.0"]) assert.equal(apri(pagina("it", { license }), '{"prova-x":"declared-cc-by-4-0"}').visibile(), true, license);
    assert.equal(apri(pagina("it", { license: "CC-BY 4.0" }), '{"prova-x":"declared-cc-by-4-0"}').visibile(), false, "stessa licenza scritta in altro modo");
    assert.equal(apri(pagina("it"), '{"prova-x":"undeclared"}').visibile(), true);
    assert.equal(apri(pagina("it"), '{"altro":"declared-cc-by-4-0"}').visibile(), true);
  });

  it("stessa chiave in italiano, in inglese, nella scheda e nella dashboard", () => {
    const chiave = (html) => html.match(/data-dcl-licence="([^"]+)"/)[1];
    for (const [license, stato] of [["CC BY 4.0", "declared-cc-by-4-0"], [null, "undeclared"]]) {
      const f = cornici(license);
      const html = [pagina("it", { license }), pagina("en", { license }), ...Object.values(f).filter((x) => x.notice?.licence).map((x) => renderFrameBand(x))];
      assert.ok(Object.values(f).some((x) => x.kind === "dataset"), "manca la dashboard");
      assert.equal(html.length, 5);
      for (const h of html) assert.equal(chiave(h), `prova-x:${stato}`);
    }
  });

  it("memoria assente o rovinata: avviso visibile e chiusura valida per la pagina", () => {
    const negata = apri(pagina("it"), undefined, { senzaMemoria: true });
    assert.equal(negata.visibile(), true);
    negata.chiudi.click();
    assert.equal(negata.visibile(), false);
    for (const stato of ["{", "null", "[1]", '{"x\\"]{}*":"declared"}']) assert.equal(apri(pagina("it"), stato).visibile(), true, stato);
  });

  it("una sola icona di avviso, accanto al riquadro e non nel titolo, con e senza licenza", () => {
    for (const license of ["CC BY 4.0", null]) {
      const f = Object.values(cornici(license)).filter((x) => x.notice?.licence);
      for (const html of [pagina("it", { license }), pagina("en", { license }), ...f.map((x) => renderFrameBand(x))]) {
        const avviso = new JSDOM(html).window.document.querySelector(".dcl-frame-notice");
        assert.equal(avviso.querySelectorAll(":scope > .dcl-icon").length, 1);
        assert.equal(avviso.querySelector(".dcl-frame-notice-title .dcl-icon"), null);
      }
    }
  });
  it("senza JavaScript il pulsante è nascosto; con, ha nome nella lingua della pagina", () => {
    for (const [locale, nome] of [["it", "Chiudi l'avviso sulla licenza"], ["en", "Dismiss the licence notice"]]) {
      const b = new JSDOM(pagina(locale)).window.document.querySelector("[data-dcl-notice-close]");
      assert.equal(b.hidden, true);
      assert.deepEqual([b.tagName, b.type, b.getAttribute("aria-label")], ["BUTTON", "button", nome]);
    }
  });

  it("lo script dell'head precede la cornice", () => {
    const h = renderShellHeader({ path: "/schede/prova-x", frame: cornici(null)["/schede/prova-x"] });
    assert.ok(h.indexOf(NOTICE_HEAD_SCRIPT) >= 0 && h.indexOf(NOTICE_HEAD_SCRIPT) < h.indexOf('data-dcl-licence="'));
  });
});

describe("testata e scheda metadati", () => {
  it("dashboard: il nome della licenza resta nei metadati con l'avviso chiuso", () => {
    const riga = (license) => Object.values(cornici(license)).find((f) => f.kind === "dataset").aside.metadata.find(([k]) => k === "Licenza")[1];
    assert.equal(riga("CC BY 4.0"), "CC BY 4.0 (dichiarata, non verificata)");
    assert.equal(riga(null), "non dichiarata");
  });

  it("nessun badge in testata; stato, licenza e fonte restano nella pagina", () => {
    for (const [locale, stato, licenza] of [["it", "Pubblicato in Explorer", "Licenza"], ["en", "Published in Data Explorer", "Licence"]]) {
      const doc = new JSDOM(pagina(locale)).window.document;
      assert.equal(doc.querySelector(".dcl-pagehead .dcl-badge"), null);
      const righe = [...doc.querySelectorAll("aside .dcl-meta-list > div")].map((r) => [r.querySelector("dt").textContent, r.querySelector("dd").textContent]);
      assert.ok(righe.some(([, v]) => v === stato), stato);
      assert.ok(righe.some(([k, v]) => k === licenza && v.startsWith("CC BY 4.0")));
      // Il link alla fonte non dipende dall'avviso.
      assert.ok([...doc.querySelectorAll('dl [data-field="card.source"] a')].some((a) => a.href === "https://example.org/x"));
    }
    const f = cornici(null)["/schede/prova-x"];
    assert.doesNotMatch(renderFrameBand(f), /dcl-badge|Generato dal catalogo/);
    assert.match(renderFrameAside(f), /Pubblicato in Explorer[\s\S]*non dichiarata/);
  });
});
