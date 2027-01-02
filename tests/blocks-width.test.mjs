/**
 * blocks-width.test.mjs — grafici delle schede alla larghezza della colonna.
 * Con il `width` di Framework (tutta la pagina) gli SVG venivano rimpiccioliti
 * accanto alla barra laterale: linee schiacciate e testi illeggibili.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { BLOCKS, GEO, render } from "./blocks-dom-parity.mjs";
import { renderDataCardPage } from "../src/import/pages/data-card.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Documento con i blocchi disegnati a una larghezza data. */
const draw = async (width, blocks) => new JSDOM((await render(ROOT, { width }, blocks))["anno:null"]).window.document;
const size = (svg) => [Number(svg.getAttribute("width")), Number(svg.getAttribute("height"))];
const charts = (doc) => [...doc.querySelectorAll("svg")].filter((s) => s.querySelector('[aria-label="x-axis tick label"]'));

describe("larghezza di disegno dei grafici nelle schede", () => {
  it("le schede usano la cornice comune, che misura la colonna: mai la larghezza della pagina", () => {
    for (const locale of ["it", "en"]) {
      const code = renderDataCardPage(locale);
      assert.match(code, /corniciBlocchi\(card, \{/);
      assert.match(code, /mountDatasetDetail\(\{ card, geo, plot, d3, html, locale: "(it|en)", root: cornici \}\)/);
      assert.doesNotMatch(code, /\bwidth\b(?!:)/);
    }
  });

  it("ogni grafico è largo quanto la colonna", async () => {
    for (const width of [343, 624, 795]) {
      const svgs = charts(await draw(width, BLOCKS));
      assert.ok(svgs.length >= 3, `grafici trovati: ${svgs.length}`);
      for (const svg of svgs) assert.equal(size(svg)[0], width);
    }
  });

  it("la mappa si adatta con il CSS: stesso disegno a ogni larghezza", async () => {
    for (const [level, riquadro] of [["regioni", "0 0 364 408"], ["nuts3", "0 0 600 588"]]) {
      const map = BLOCKS.filter((b) => b.type === "map" && b.level === level && b.data.length);
      const svg = async (width) => (await draw(width, map)).querySelector(".dcl-map-box > svg");
      assert.equal((await svg(343)).getAttribute("viewBox"), riquadro);
      assert.equal((await svg(343)).hasAttribute("width"), false);
      assert.equal((await svg(343)).outerHTML, (await svg(795)).outerHTML);
    }
  });

  it("i grafici per anno crescono in altezza con la colonna, con un tetto", async () => {
    for (const [type, heights] of [["series", [300, 331, 420]], ["composition", [340, 340, 420]]]) {
      const blocks = BLOCKS.filter((b) => b.type === type);
      for (const [i, width] of [343, 624, 795].entries()) {
        const sizes = charts(await draw(width, blocks)).map(size);
        assert.ok(sizes.length, type);
        for (const s of sizes) assert.deepEqual(s, [width, heights[i]], type);
      }
    }
  });

  it("il grafico a barre non è più piccolo di quello a linea", async () => {
    const bars = BLOCKS.filter((b) => b.view === "bars");
    for (const [width, height] of [[343, 360], [720, 418], [795, 460]]) {
      const sizes = charts(await draw(width, bars)).map(size);
      assert.ok(sizes.length);
      for (const s of sizes) assert.deepEqual(s, [width, height]);
    }
  });

  it("il margine si allarga per le etichette lunghe dell'asse", async () => {
    const [base] = BLOCKS.filter((b) => b.type === "series" && b.secondary_label);
    const left = async (block) => {
      const doc = await draw(795, [block]);
      const label = doc.querySelector('[aria-label="y-axis tick label"] text');
      return Number(label.getAttribute("transform").match(/translate\(([\d.]+)/)[1]);
    };
    const long = { ...base, y_format: "mlnEur", data: [{ x: 2023, y: 1900000 }, { x: 2024, y: 2200000 }] };
    const [a, b] = [await left(base), await left(long)];
    assert.ok(b >= a + 25, `${a} → ${b}`);
  });
});
