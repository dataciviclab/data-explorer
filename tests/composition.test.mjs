/**
 * Blocco condiviso `composition` (FU-BLOCCO-COMPOSITION e A4): colori del tema
 * scelto sul sito, valori al passaggio del mouse, etichette dell'asse che si
 * adattano alla larghezza, titolo e tabella equivalente nella pagina unificata.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { confiniComposizione, etichetteAsse, quoteComposizione } from "../src/import/blocks.js";
import { bloccoLocale, tabellaBlocco, titoloBlocco } from "../src/import/dataset-detail.js";
import { categorical } from "../src/import/palette.js";
import { render } from "./blocks-dom-parity.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const punti = (...v) => v.map(([x, group, y]) => ({ x, group, y }));
const blocco = (data, extra = {}) => ({
  type: "composition", title: "Composizione per titolo", title_en: "Breakdown", x_label: "Anno", x_label_en: "Year", y_label: "Quota sul totale", y_label_en: "Share of total",
  by_label: "titolo di entrata", by_label_en: "revenue category", y_format: "euroCompact", normalize: true, groups: [...new Set(data.map((d) => d.group))], data, ...extra,
});
const DICIOTTO = blocco(Array.from({ length: 18 }, (_, i) => 2008 + i).flatMap((x) => punti([x, "Tributarie", 3e11], [x, "Prestiti", 1e11])));
const disegna = async (b, ctx = {}) => new JSDOM((await render(ROOT, ctx, [b]))["anno:null"]).window.document;
const barre = (doc) => [...doc.querySelectorAll('[aria-label="bar"]:not([aria-hidden]) rect')];
const anni = (doc) => [...doc.querySelectorAll('[aria-label="x-axis tick label"] text')].map((t) => t.textContent);

describe("colori del tema scelto sul sito", () => {
  const css = readFileSync(resolve(ROOT, "src/tokens.css"), "utf-8").replace(/\r\n/g, "\n");
  const token = (testo) => [...testo.matchAll(/--dcl-cat-(\d): (#[0-9A-F]{6});/gi)].map((m) => m[2]);

  it("i token coincidono con la palette del Lab in chiaro, scuro e senza JavaScript", () => {
    const parte = (inizio) => { const i = css.indexOf(inizio); assert.ok(i >= 0, inizio); return css.slice(i, css.indexOf("\n}", i)); };
    assert.deepEqual(token(parte('[data-theme="light"] {')), categorical.light);
    assert.deepEqual(token(parte('\n[data-theme="dark"] {')), categorical.dark);
    assert.deepEqual(token(parte(":root:not([data-theme]) {")), categorical.dark);
  });

  it("barre e legenda usano i token; oltre otto gruppi si ricomincia", async () => {
    const doc = await disegna(blocco(Array.from({ length: 9 }, (_, i) => ({ x: 2020, group: `G${i}`, y: 1 }))));
    const usati = barre(doc).map((r) => r.getAttribute("fill").match(/^var\(--dcl-cat-(\d), #[0-9A-F]{6}\)$/i)?.[1]);
    assert.deepEqual(usati, ["1", "2", "3", "4", "5", "6", "7", "8", "1"]);
    const legenda = [...doc.querySelectorAll('[class*="-swatch"] > svg')];
    assert.equal(legenda.length, 9);
    assert.ok(legenda.every((s) => s.outerHTML.includes("var(--dcl-cat-") && s.getAttribute("aria-hidden") === "true"));
  });
});

describe("quote", () => {
  it("proporzionali per anno; nessuna quota con totale zero, valori mancanti o negativi", () => {
    const q = quoteComposizione(blocco(punti([2020, "A", 3], [2020, "B", 1], [2021, "A", 0], [2022, "A", 5], [2022, "B", null], [2023, "A", 5], [2023, "B", -1], [2023, "C", 2])));
    assert.deepEqual(q.map((r) => r.quota), [75, 25, null, 100, null, null, null, null]);
  });
});

describe("linea tra i segmenti", () => {
  const PICCOLI = blocco(punti([2020, "A", 500], [2020, "B", 1], [2020, "C", 499], [2021, "A", 400], [2021, "B", 0], [2021, "C", 600]));
  const misure = (r) => ["x", "y", "width", "height"].map((k) => Number(r.getAttribute(k)));
  const tratti = (doc) => [...doc.querySelectorAll('[aria-label="bar"][aria-hidden="true"] rect')].map(misure);

  it("cade sui confini delle barre, dentro il segmento più alto: quello piccolo resta intero", async () => {
    for (const normalize of [true, false]) {
      const doc = await disegna({ ...PICCOLI, normalize });
      const rett = barre(doc).map(misure);
      const linee = tratti(doc);
      assert.equal(linee.length, 3, "due confini nel 2020, uno nel 2021: il valore zero non ne ha");
      for (const [x, y, , spessore] of linee) {
        const simile = (a, b) => Math.abs(a - b) < 0.01;
        assert.ok(simile(spessore, 0.75));
        const colonna = rett.filter((q) => simile(q[0], x) && q[3] > 0);
        // Tutta dentro un solo segmento, a filo del confine, e quel segmento è il più alto dei due.
        const ospite = colonna.find((q) => (simile(q[1], y) || simile(q[1] + q[3], y + spessore)) && q[3] > spessore);
        assert.ok(ospite, "a filo di un confine");
        const vicino = colonna.find((q) => q !== ospite && (simile(q[1] + q[3], y) || simile(q[1], y + spessore)));
        assert.ok(vicino && ospite[3] >= vicino[3], "nel segmento più alto dei due");
      }
    }
  });

  it("le altezze restano proporzionali ai valori", async () => {
    const altezze = barre(await disegna(PICCOLI)).map((r) => misure(r)[3]);
    const area = altezze[0] + altezze[1] + altezze[2];
    [0.5, 0.001, 0.499, 0.4, 0, 0.6].forEach((q, i) => assert.ok(Math.abs(altezze[i] / area - q) < 1e-6, `${i}`));
  });

  it("nessuna linea tra segmenti troppo bassi, in barre singole o con valori negativi", () => {
    assert.deepEqual(confiniComposizione(blocco(punti([2020, "A", 1000], [2020, "B", 1], [2020, "C", 1])), 300).map((c) => c.sotto), [true]);
    assert.deepEqual(confiniComposizione(blocco(punti([2020, "A", 5], [2021, "A", 5], [2021, "B", -2])), 300), []);
  });

  it("colore dello sfondo del tema, nascosta ai lettori di schermo", async () => {
    const gruppi = [...(await disegna(PICCOLI)).querySelectorAll('[aria-label="bar"][aria-hidden]')];
    assert.ok(gruppi.length && gruppi.every((g) => g.getAttribute("fill").startsWith("var(--dcl-surface") && g.getAttribute("aria-hidden") === "true"));
  });
});

it("legenda: un elenco con una voce per gruppo", async () => {
  const voci = [...(await disegna(DICIOTTO)).querySelectorAll('[role="list"] > [role="listitem"]')];
  assert.deepEqual(voci.map((v) => v.textContent), DICIOTTO.groups);
});

describe("etichette dell'asse", () => {
  it("tutte se ci stanno, altrimenti a passo costante con l'ultimo anno", () => {
    const a = Array.from({ length: 18 }, (_, i) => 2008 + i);
    assert.deepEqual(etichetteAsse(a, 740), a);
    assert.deepEqual(etichetteAsse(a, 283), [2010, 2013, 2016, 2019, 2022, 2025]);
    assert.deepEqual(etichetteAsse([2024], 10), [2024]);
  });

  it("a ogni larghezza: nessuna sovrapposizione e tutte le barre", async () => {
    for (const width of [288, 343, 624, 795]) {
      const doc = await disegna(DICIOTTO, { width });
      const etichette = [...doc.querySelectorAll('[aria-label="x-axis tick label"] text')].map((t) => Number(t.getAttribute("transform").match(/translate\(([\d.]+)/)[1]));
      for (const [i, x] of etichette.slice(1).entries()) assert.ok(x - etichette[i] >= 26, `${width}: ${x - etichette[i]}`);
      assert.equal(barre(doc).length, 36);
      assert.equal(anni(doc).at(-1), "2025");
    }
    assert.equal(anni(await disegna(DICIOTTO, { width: 795 })).length, 18);
  });
});

describe("pagina unificata (A4)", () => {
  const it_ = bloccoLocale(DICIOTTO, "it");
  const en = bloccoLocale(DICIOTTO, "en");
  const tab = (b, locale) => new JSDOM(tabellaBlocco(b, null, locale)).window.document;
  const riga = (doc, i = 0) => [...doc.querySelectorAll("tbody tr")[i].children].map((c) => c.textContent);

  it("titolo con il periodo dei dati", () => {
    assert.equal(titoloBlocco(it_, null, "it"), "Composizione per titolo · 2008–2025");
    assert.equal(titoloBlocco(en, null, "en"), "Breakdown · 2008–2025");
    assert.equal(titoloBlocco(bloccoLocale(blocco(punti([2020, "A", 1])), "it"), null, "it"), "Composizione per titolo · 2020");
  });

  it("tabella: una riga per anno e gruppo, con quota e valore, nelle due lingue", () => {
    const i = tab(it_, "it");
    assert.equal(i.querySelectorAll("tbody tr").length, 36);
    assert.deepEqual([...i.querySelectorAll("th[scope=col]")].map((t) => t.textContent), ["Anno", "Titolo di entrata", "Quota sul totale", "Valore"]);
    assert.deepEqual(riga(i), ["2008", "Tributarie", "75,0%", "€ 300,0 Mld"]);
    const e = tab(en, "en");
    assert.deepEqual([...e.querySelectorAll("th[scope=col]")].map((t) => t.textContent), ["Year", "Revenue category", "Share of total", "Value"]);
    assert.deepEqual(riga(e), ["2008", "Tributarie", "75.0%", "€300.0bn"]);
    assert.equal(e.querySelector("tbody th[lang]").getAttribute("lang"), "it");
    for (const r of i.querySelectorAll("tbody tr")) assert.equal(r.querySelectorAll('th[scope="row"]').length, 2, "anno e gruppo sono intestazioni di riga");
  });

  it("valori mancanti dichiarati; senza `normalize` nessuna colonna quota", () => {
    const b = bloccoLocale(blocco(punti([2020, "A", 1e9], [2020, "B", null])), "it");
    assert.deepEqual(riga(tab(b, "it"), 1), ["2020", "B", "nessun dato", "nessun dato"]);
    const assoluti = bloccoLocale(blocco(punti([2020, "A", 1e9]), { normalize: false, y_label: "Entrate" }), "it");
    assert.deepEqual([...tab(assoluti, "it").querySelectorAll("th[scope=col]")].map((t) => t.textContent), ["Anno", "Titolo di entrata", "Entrate"]);
  });
});
