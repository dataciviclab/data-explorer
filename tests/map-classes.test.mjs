/**
 * map-classes.test.mjs — classi di colore delle mappe: quantili sui valori delle
 * aree disegnate, e casi in cui le classi non possono essere tutte uguali.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import * as plot from "@observablehq/plot";
import { JSDOM } from "jsdom";
import { MACROAREE, REGIONI, classiMappa, filtroMacroaree, modelloRegioni, montaMappa, tabellaMappa, vistaMappa } from "../src/import/choropleth-map.js";
import { bloccoLocale, tabellaRegioni } from "../src/import/dataset-detail.js";
import { GEO, render } from "./blocks-dom-parity.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const COLORI = ["1", "2", "3", "4", "5", "6", "7"];
const classi = (valori) => classiMappa(valori, COLORI);
/** Aree per classe, come le colora la scala a soglie di Plot. */
const quante = (valori) => {
  const { soglie, range } = classi(valori);
  const scala = plot.scale({ color: { type: "threshold", domain: soglie, range } });
  return range.map((c) => valori.filter((v) => scala.apply(v) === c).length);
};
const serie = (n, f = (i) => i) => Array.from({ length: n }, (_, i) => f(i));

describe("classiMappa", () => {
  it("quantili: tutti i colori usati, anche con un valore molto più alto degli altri", () => {
    const valori = [...serie(19, (i) => i + 1), 1000];
    assert.deepEqual(quante(valori), [3, 3, 3, 2, 3, 3, 3]);
    assert.deepEqual(classi(valori).range, COLORI);
    assert.equal(classi(valori).equilibrate, true);
  });

  it("le soglie sono i quantili di Plot, in ordine crescente", () => {
    const valori = serie(1263, (i) => ((i * 7919) % 1263) / 3);
    // Stesso calcolo, alla cifra, anche con valori reali e con pochi numeri.
    for (const v of [valori, serie(20, (i) => 1234.5 * 1.37 ** i), serie(8, (i) => i / 7 - 0.3)]) {
      assert.deepEqual(classi(v).soglie, plot.scale({ color: { type: "quantile", range: COLORI, domain: v } }).domain);
    }
    assert.equal(classi(valori).equilibrate, true);
  });

  it("molti valori uguali: nessuna soglia ripetuta, nessuna classe vuota, equilibrio non dichiarato", () => {
    const valori = [...serie(12, () => 0), 1, 2, 3, 4, 5, 6, 7, 8];
    const { soglie, range, equilibrate } = classi(valori);
    assert.equal(new Set(soglie).size, soglie.length);
    assert.deepEqual(quante(valori), [14, 3, 3]);
    assert.ok(quante(valori).every((n) => n > 0));
    assert.deepEqual([range[0], range.at(-1)], ["1", "7"]);
    assert.equal(equilibrate, false);
  });

  it("meno valori distinti che colori: una classe per valore, su tutta la scala", () => {
    assert.deepEqual(quante([1, 1, 2, 2, 3, 3]), [2, 2, 2]);
    assert.deepEqual(classi([1, 1, 2, 2, 3, 3]).range, ["1", "4", "7"]);
    assert.deepEqual(quante([5, 9]), [1, 1]);
  });

  it("valori tutti uguali, anche zero: una sola classe, nessuna soglia", () => {
    for (const v of [0, 5, -3]) {
      const c = classi([v, v, v]);
      assert.deepEqual([c.soglie, c.range, c.equilibrate], [[], ["4"], false]);
    }
    assert.deepEqual(classi([7]).soglie, []);
  });

  it("negativi e zero sono valori come gli altri, dal più basso al più alto", () => {
    const valori = serie(21, (i) => i - 10);
    assert.deepEqual(quante(valori), serie(7, () => 3));
    assert.ok(classi(valori).soglie[0] < 0 && classi(valori).soglie.at(-1) > 0);
  });
});

describe("mappa regionale", () => {
  const NOMI = REGIONI.map((r) => r.istat);
  const quadrato = (i) => ({ type: "Polygon", coordinates: [[[i, 41], [i + 1, 41], [i + 1, 42], [i, 42], [i, 41]]] });
  const geo = { ...GEO, regioniGeo: { type: "FeatureCollection", features: NOMI.map((n, i) => ({ type: "Feature", properties: { DEN_REG: n }, geometry: quadrato(i) })) } };
  const blocco = (data) => ({ type: "map", title: "M", year: 2024, dimension_label: "Regione", measure_label: "Misura", measure_format: "num", data: data.map(([region, value]) => ({ region, value })) });
  const disegna = async (data, locale = "it", confini = geo) => new JSDOM((await render(ROOT, { locale, geo: confini }, [blocco(data)]))["anno:null"]).window.document;
  const BASE = NOMI.filter((n) => !/Trentino/.test(n)).map((n, i) => [n, (i + 1) * 10]);
  const legenda = (doc) => [...doc.querySelectorAll(".dcl-map-classes button")].map((b) => [...b.children].slice(1).map((x) => x.textContent));
  const conteggi = (doc) => legenda(doc).map(([, n]) => parseInt(n, 10));

  it("Trento e Bolzano, sommate, contano come una regione: 21 righe, 20 aree", async () => {
    const doc = await disegna([...BASE, ["Provincia Autonoma Trento", 40], ["Provincia Autonoma Bolzano", 55]]);
    assert.deepEqual(conteggi(doc).sort(), [2, 3, 3, 3, 3, 3, 3]);
    // La somma (95) fa da soglia o da valore; 40 e 55 da sole non spostano i quantili.
    assert.deepEqual(legenda(doc), legenda(await disegna([...BASE, ["Trentino-Alto Adige", 95]])));
  });

  it("conteggi della legenda, colori delle aree e tabella raccontano le stesse classi", async () => {
    const dati = [...BASE, ["Trentino-Alto Adige", 95]];
    const doc = await disegna(dati);
    const aree = [...doc.querySelectorAll("[data-area]")].map((a) => a.getAttribute("style").match(/--dcl-seq-\d/)[0]);
    const campioni = [...doc.querySelectorAll(".dcl-map-classes .dcl-map-swatch")].map((c) => c.getAttribute("style").match(/--dcl-seq-\d/)[0]);
    assert.deepEqual(conteggi(doc), campioni.map((c) => aree.filter((a) => a === c).length));
    const celle = [...new JSDOM(tabellaRegioni(blocco(dati))).window.document.querySelectorAll(".dcl-map-swatch")].map((c) => c.getAttribute("style").match(/--dcl-seq-\d/)[0]);
    assert.deepEqual(celle.toSorted(), aree.toSorted());
  });

  it("una regione divisa in più poligoni (isole) conta una volta sola", async () => {
    const isole = serie(60, () => ({ type: "Feature", properties: { DEN_REG: "Lazio" }, geometry: quadrato(5) }));
    const con = await disegna(BASE, "it", { ...geo, regioniGeo: { ...geo.regioniGeo, features: [...geo.regioniGeo.features, ...isole] } });
    assert.deepEqual(legenda(con), legenda(await disegna(BASE)));
    assert.equal(con.querySelectorAll("[data-area]").length, 20);
  });

  it("righe senza area sulla mappa (Italia) non entrano nei quantili", async () => {
    assert.deepEqual(legenda(await disegna([...BASE, ["Italia", 1e9]])), legenda(await disegna(BASE)));
  });

  it("dato assente e zero distinti in legenda, mappa, tabella e lettore di schermo, nelle due lingue", async () => {
    for (const [locale, assente, zero] of [["it", "Dato non disponibile", "Zero effettivo"], ["en", "Data not available", "Actual zero"]]) {
      const dati = BASE.map(([n, v], i) => [n, i < 5 ? null : i === 5 ? 0 : v]);
      const doc = await disegna(dati, locale);
      assert.deepEqual(legenda(doc).at(-1), [assente, "6 reg."]);
      assert.equal(conteggi(doc).slice(0, -1).reduce((a, b) => a + b, 0), 14);
      const nomi = [...doc.querySelectorAll("[data-area]")];
      assert.equal(nomi.filter((a) => a.getAttribute("aria-label").includes(assente)).length, 6);
      assert.ok(nomi.filter((a) => a.getAttribute("aria-label").includes(assente)).every((a) => /url\(/.test(a.getAttribute("style"))));
      assert.equal(nomi.filter((a) => a.getAttribute("aria-label").includes(zero)).length, 1);
      assert.match(tabellaRegioni(bloccoLocale(blocco(dati), locale), locale), new RegExp(zero));
    }
    assert.equal(legenda(await disegna([...BASE, ["Trentino-Alto Adige", 1]])).some(([t]) => /disponibile/.test(t)), false);
  });

  it("valori tutti uguali: una classe; nessun valore: messaggio, nessuna mappa", async () => {
    assert.deepEqual(legenda(await disegna(NOMI.map((n) => [n, 5]))), [["5", "20 reg."]]);
    assert.equal((await disegna([["Lazio", null]])).querySelectorAll("svg").length, 0);
  });
});

describe("componente della mappa", () => {
  const valori = new Map(REGIONI.slice(0, 19).map((r, i) => [r.id, i * 10]));
  const m = modelloRegioni(valori);
  const o = { id: "m", locale: "it", formato: String, esatto: () => "", periodo: "2024", fonte: "ISTAT", misura: "Prova", unita: "€", titolo: "Prova · 2024", tracciati: Object.fromEntries(REGIONI.map((r, i) => [r.id, `M${i} 0L1 1L2 2Z`])) };
  const pagina = () => {
    const { window } = new JSDOM(`<div id="r">${filtroMacroaree(m, o)}${vistaMappa(m, o)}${tabellaMappa(m, o)}</div>`);
    const r = window.document.getElementById("r");
    return { r, w: window, api: montaMappa(r, m, o), righe: () => [...r.querySelectorAll("tbody tr")].map((t) => t.cells[1].textContent) };
  };
  const sbiadite = (r) => r.querySelectorAll("path.is-dim").length;

  it("le 20 regioni: codici unici, macroaree ISTAT", () => {
    assert.equal(new Set(REGIONI.map((r) => r.id)).size, 20);
    assert.deepEqual(Object.keys(MACROAREE).map((g) => REGIONI.filter((r) => r.gruppo === g).length), [4, 4, 4, 6, 2]);
  });

  it("filtro per macroarea: attenua la mappa e filtra la tabella, senza cambiare classi ed estremi", () => {
    const { r, righe } = pagina();
    const filtro = r.querySelector(".dcl-map-filter");
    assert.equal(filtro.hidden, false);
    assert.deepEqual([...filtro.querySelectorAll("button")].map((b) => b.textContent), ["Tutte (20)", "Nord-Ovest (4)", "Nord-Est (4)", "Centro (4)", "Sud (6)", "Isole (2)"]);
    const prima = r.querySelector(".dcl-map-side").outerHTML;
    filtro.querySelector('[data-gruppo="IS"]').click();
    assert.deepEqual(righe(), ["Sicilia", "Sardegna"]);
    assert.equal(sbiadite(r), 18);
    assert.equal(r.querySelector(".dcl-map-side").outerHTML, prima);
    filtro.querySelector('[data-gruppo=""]').click();
    assert.equal(righe().length, 20);
    assert.equal(sbiadite(r), 0);
  });

  it("selezione con Invio e Spazio: stato annunciato, resta dopo aver lasciato la regione, si toglie ripetendola", () => {
    const { r, w } = pagina();
    const lazio = r.querySelector('[data-area="12"]');
    const box = r.querySelector(".dcl-choropleth-inspector");
    const premi = (key) => lazio.dispatchEvent(new w.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    assert.equal(lazio.getAttribute("tabindex"), "0");
    premi("Enter");
    assert.equal(lazio.getAttribute("aria-pressed"), "true");
    lazio.dispatchEvent(new w.Event("blur"));
    assert.match(box.textContent, /Lazio.*ISTAT 12 · ITI4.*110.*#8\/19.*2024 · ISTAT/s);
    premi(" ");
    assert.equal(lazio.getAttribute("aria-pressed"), "false");
    lazio.dispatchEvent(new w.Event("blur"));
    assert.match(box.textContent, /^Passa il cursore/);
  });

  it("legenda: il focus evidenzia una classe, il clic la fissa", () => {
    const { r, w } = pagina();
    const voce = r.querySelector('[data-classe="0"]');
    voce.dispatchEvent(new w.Event("focus"));
    assert.equal(sbiadite(r), 20 - m.classi[0].n);
    voce.dispatchEvent(new w.Event("blur"));
    assert.equal(sbiadite(r), 0);
    r.querySelector('[data-classe="assente"]').click();
    assert.equal(sbiadite(r), 19);
  });

  it("tabella ordinabile, con lo stato annunciato e le regioni senza dato in fondo", () => {
    const { r, righe } = pagina();
    const ordina = (k) => r.querySelector(`[data-ordina="${k}"]`).click();
    assert.deepEqual([righe()[0], righe().at(-1)], ["Sicilia", "Sardegna"]);
    ordina("valore");
    assert.deepEqual([righe()[0], righe().at(-1)], ["Piemonte", "Sardegna"]);
    assert.equal(r.querySelector('[data-ordina="valore"]').closest("th").getAttribute("aria-sort"), "ascending");
    ordina("nome");
    assert.equal(righe()[0], "Abruzzo");
  });

  it("molte aree: un solo punto di focus e le frecce per scorrerle", () => {
    const d = { ...o, scorri: true, italia: false };
    const { window } = new JSDOM(`<div id="r">${vistaMappa(m, d)}</div>`);
    const r = window.document.getElementById("r");
    montaMappa(r, m, d);
    const svg = r.querySelector("svg");
    assert.equal(r.querySelectorAll("path[tabindex]").length, 0);
    assert.equal(svg.tabIndex ?? svg.getAttribute("tabindex"), 0);
    const premi = (key) => svg.dispatchEvent(new window.KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    premi("ArrowRight");
    assert.match(r.querySelector(".dcl-choropleth-inspector").textContent, /Piemonte/);
    premi("End");
    assert.match(r.querySelector(".dcl-choropleth-inspector").textContent, /Sardegna/);
    premi("ArrowRight");
    assert.match(r.querySelector(".dcl-choropleth-inspector").textContent, /Piemonte/);
  });
});

describe("mappa della Home", () => {
  it("non condivide classi con il componente: le sue regole non spostano il riquadro dell'hero", () => {
    const leggi = (f) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
    const classi = (testo) => new Set(testo.match(/\bdcl-(?:map|choropleth)(?:-[a-z]+)*\b/g));
    const componente = classi(leggi("import/choropleth-map.js"));
    for (const f of ["index.md", "en/index.md", "import/home.js"]) {
      const home = classi(leggi(f));
      assert.ok(home.size > 2, f);
      assert.deepEqual([...home].filter((c) => componente.has(c)), [], f);
    }
  });
});
