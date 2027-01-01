/**
 * F1 lotto 1: pagina unificata del dataset (`/catalogo/:slug`, `/en/catalog/:slug`).
 * Template, anni e coperture dai dati, aree senza dato distinte dallo zero,
 * tabelle equivalenti, lingua dei valori, citazione. Le verifiche sui dati veri
 * girano solo con lo snapshot installato.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { html } from "htl";
import * as plot from "@observablehq/plot";
import { areeNuts3, celleKpi, renderBlock, valoriPerCodice } from "../src/import/blocks.js";
import {
  DETAIL_TEXT, anniSelezionabili, annoBlocco, bloccoLocale, coperturaNuts3, coperturaProvince, filtraNuts3, formatter, mountCitation, mountDatasetDetail, righeNuts3, serieByCompleta, serieCompleta, tabellaBlocco, tabellaNuts3, tabellaProvince, testoNonDisegnati, titoloBlocco,
} from "../src/import/dataset-detail.js";
import { renderDatasetPage, valoreMarcato } from "../src/import/pages/dataset-page.js";
import { ALTRA_EDIZIONE, conteggiPerNota, incoerenzeElenchi, nonDisegnati, TERRITORI_ESCLUSI } from "../scripts/nuts3-non-disegnati.mjs";
import { sequential } from "../src/import/palette.js";

const NUTS3 = JSON.parse(readFileSync("src/data/nuts3-2021-60M.geojson", "utf-8"));
const GEOMETRIE = { nuts3: "gisco-nuts3-2021-60m", regioni: "istat-regioni-2026" };
const text = (s) => new JSDOM(s).window.document;

const map = { type: "map", level: "nuts3", title: "Furti per regione", title_en: "Thefts by region", year: 2024, dimension_label: "NUTS3", measure_label: "Furti", measure_label_en: "Thefts", measure_format: "num", data: [{ region: "ITC11", value: 0 }, { region: "ITC12", value: 50 }, { region: "FR101", value: 90 }, { region: "ITZZZ", value: 7 }, { region: "ITC13", value: null }] };
const kpi = { type: "kpi", title: "", items: [{ label: "Furti in Italia", label_en: "Thefts in Italy", value: 30, format: "num", delta: true, series: [{ x: 2020, y: 10 }, { x: 2023, y: 20 }, { x: 2024, y: 30 }] }, { label: "Distanza dalla media UE (%)", label_en: "Distance from the EU average (%)", value: 5, format: "num", series: [{ x: 2024, y: 5 }] }] };
const series = { type: "series", title: "Italia", title_en: "Italy", x_label: "Anno", x_label_en: "Year", y_label: "Furti", y_label_en: "Thefts", y_format: "num", secondary_label: "Media UE", secondary_label_en: "EU average", data: [{ x: 2020, y: 10, s: 9 }, { x: 2023, y: 20, s: 0 }, { x: 2024, y: 30, s: 25 }] };
const ranking = { type: "ranking", title: "Top province", title_en: "Top provinces", year: 2023, view: "table", dimension_label: "Provincia", dimension_label_en: "Province", measure_label: "Furti", measure_label_en: "Thefts", measure_format: "num", data: [{ label: "Roma", value: 9, year: 2022 }, { label: "Milano", value: 12, year: 2023 }, { label: "Roma", value: 11, year: 2023 }] };
const aumenti = { type: "ranking", title: "Aumenti", title_en: "Increases", year: null, view: "table", dimension_label: "Regione", dimension_label_en: "Region", measure_label: "Punti", measure_label_en: "Points", measure_format: "num", dimension_lang: "en", data: [{ label: "Oslo", value: 3 }, { label: "Paris", value: 2 }] };
const card = {
  slug: "eurostat_crime_nuts3", url_slug: "prova", name: "Furti", name_en: "Thefts", description: "Police-recorded offences", description_en: "Police-recorded offences", theme: "giustizia", theme_name: "Giustizia", theme_name_en: "Justice",
  published: true, period: { start: 2020, end: 2024 }, source: "Eurostat · X", source_url: "https://ec.europa.eu/x", license: "© EU, source: Eurostat (Decisione 2011/833/UE)", source_id: "eurostat", registry_source: "eurostat", rows_clean: 12345,
  marts: ["mart_a"], run: { finished_at: "2026-12-20T16:35:33Z" }, warnings: [], warning_codes: [], notes: ["Nota."], notes_en: ["Note."],
  links: { pipeline: "https://github.com/x/y", parquet: "https://storage.googleapis.com/a/b.parquet", query: "https://example.org/sql" },
  dictionary: [{ name: "geo", type: "VARCHAR", role: "dimension", semantic_type: "nuts", description: "Codice" }, { name: "value", type: "DOUBLE", role: "metric", semantic_type: "", description: "" }],
  blocks: [kpi, series, map, ranking, aumenti],
};
const data = (over = {}) => ({ card: { ...card, ...over }, dataset: { tags: ["furti"] }, related: [{ title: "Altro", sub: "ISTAT", href: "/dataset/altro" }], snapshotAt: "2026-12-23T11:03:40Z", copertura: [null, null, { ...coperturaNuts3(map, NUTS3), nonDisegnati: nonDisegnati(map, NUTS3) }, null, null] });
const page = (locale, over) => text(renderDatasetPage(locale, data(over)).split("```js")[0].replace(/^---[\s\S]*?---/, ""));

/** Esegue `fn` con i globali del browser di JSDOM. */
async function inBrowser(markup, fn) {
  const { window } = new JSDOM(`<!DOCTYPE html><body>${markup}</body>`, { pretendToBeVisual: true });
  // Il tooltip di Plot si aggiorna al fotogramma successivo: qui subito.
  window.requestAnimationFrame = (f) => { f(0); return 0; };
  window.cancelAnimationFrame = () => {};
  // JSDOM non misura i testi: basta che la funzione esista.
  window.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 0, height: 0 });
  Object.defineProperty(window.HTMLElement.prototype, "clientWidth", { get: () => 700 });
  const keys = ["window", "document", "Node", "Element", "HTMLElement", "SVGElement", "DocumentFragment", "Text", "NodeList", "HTMLCollection", "Event", "requestAnimationFrame", "cancelAnimationFrame"];
  const prev = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
  for (const k of keys) globalThis[k] = k === "window" ? window : window[k];
  try { return await fn(window); } finally { for (const k of keys) globalThis[k] = prev[k]; }
}
const mount = (locale, fn, over) => inBrowser(renderDatasetPage(locale, data(over)).split("```js")[0].replace(/^---[\s\S]*?---/, ""), async (w) => {
  mountDatasetDetail({ card: { ...card, ...over }, geo: { geometrie: GEOMETRIE, nuts3: NUTS3 }, plot, html, locale, root: w.document });
  return fn(w.document, w);
});

describe("aree senza dato nella mappa NUTS 3", () => {
  for (const [locale, noData, zero] of [["it", "nessun dato", "0"], ["en", "no data", "0"]]) {
    it(`area nulla e area a zero diverse per resa, legenda, tooltip e tabella (${locale})`, () => mount(locale, (doc, w) => {
      const chart = doc.querySelector('[data-ds-block="2"] [data-ds-chart]');
      const areas = [...chart.querySelectorAll('g[aria-label="geo"] path')];
      assert.equal(areas.length, 1475, "tutte le aree inquadrate sono disegnate");
      // Plot numera i tracciati di ogni gruppo nell'ordine dei dati: prima le aree senza dato, poi le altre.
      const valori = valoriPerCodice(map.data);
      const ids = areeNuts3(NUTS3).map((f) => f.properties.id);
      const ordine = [...ids.filter((id) => !valori.has(id)), ...ids.filter((id) => valori.has(id))];
      const of = (id) => areas[ordine.indexOf(id)];
      const fill = (p) => p.getAttribute("fill") ?? p.parentNode.getAttribute("fill");
      const tooltip = (id) => {
        const [x, y] = centro(of(id).getAttribute("d"));
        const svg = of(id).ownerSVGElement;
        svg.dispatchEvent(Object.assign(new w.MouseEvent("pointermove", { bubbles: true, clientX: x, clientY: y }), { pointerType: "mouse" }));
        return [...svg.querySelectorAll('g[aria-label="tip"]')].map((g) => g.textContent).join("").replace(/[\s\u200b]+/g, ""); // senza gli a capo del tooltip
      };
      assert.match(tooltip("ITC11"), new RegExp(`\\(ITC11\\):${zero}$`));
      for (const id of ["ITC14", "ITC13"]) {
        assert.match(tooltip(id), new RegExp(`\\(${id}\\):${noData.replace(" ", "")}$`));
        assert.match(fill(of(id)), /--dcl-surface-subtle/);
        assert.match(of(id).parentNode.getAttribute("stroke"), /--dcl-ink-muted/);
      }
      assert.ok(sequential.light.some((c) => c.toLowerCase() === hex(fill(of("ITC11"))).toLowerCase()), "lo zero ha un colore della scala");
      assert.equal(chart.querySelector(".legenda-senza-dato").textContent, noData);
      const row = (id) => [...doc.querySelectorAll('[data-ds-block="2"] tbody tr')].find((tr) => tr.cells[0].textContent === id);
      assert.equal(row("ITC11").cells[3].textContent, zero);
      assert.equal(row("ITC14").cells[3].textContent, noData);
      assert.equal(doc.querySelectorAll('[data-ds-block="2"] tbody tr').length, 1475);
    }));
  }

  it("la scala dei colori non dipende dalle aree senza dato", () => inBrowser("", (w) => {
    const soglie = (nuts3) => {
      const el = renderBlock(map, { html, plot, width: 640, fmt: formatter("it"), geo: { geometrie: GEOMETRIE, nuts3 }, locale: "it" });
      const div = w.document.createElement("div");
      div.append(el);
      const legenda = [...div.querySelectorAll("svg:not([aria-hidden])")][0];
      return [...legenda.querySelectorAll(".tick, text")].map((t) => t.textContent).join("|");
    };
    const conDato = { ...NUTS3, features: NUTS3.features.filter((f) => ["ITC11", "ITC12", "FR101"].includes(f.properties.id)) };
    assert.ok(soglie(NUTS3));
    assert.equal(soglie(NUTS3), soglie(conDato));
  }));

  it("copertura dai dati: extra-regio e valori nulli non contano", () => {
    const c = coperturaNuts3(map, NUTS3);
    assert.deepEqual([c.n, c.tot, c.italia.n, c.italia.tot], [3, 1475, 2, 107]);
    assert.equal(areeNuts3(NUTS3).length, 1475);
    assert.equal(valoriPerCodice(map.data).has("ITC13"), false);
  });
});

/** Centro del riquadro di un tracciato. */
function centro(d) {
  const n = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
  const [xs, ys] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)];
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

/** Colore `rgb(…)` di Plot in esadecimale. */
function hex(c) {
  const m = /rgb\((\d+), ?(\d+), ?(\d+)\)/.exec(c);
  return m ? `#${m.slice(1).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}` : String(c);
}

describe("mappa provinciale", () => {
  const square = (x, y) => ({ type: "Polygon", coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]] });
  const provinceFeatures = [
    ["Torino", "TO", "001"],
    ["Bolzano/Bozen", "BZ", "021"],
    ["Trento", "TN", "022"],
    ["Valle d'Aosta/Vallée d'Aoste", "AO", "007"],
  ].map(([prov_name, prov_acr, prov_istat_code], i) => ({
    type: "Feature",
    properties: { prov_name, prov_acr, prov_istat_code },
    geometry: square(7 + i * 2, 45),
  }));
  const provinceGeo = { features: provinceFeatures };
  const map = { type: "map", level: "province", title: "PIL per provincia", year: 2023, dimension_label: "Provincia", measure_label: "PIL", measure_format: "num", data: [{ region: "TO", value: 10 }, { region: "Bolzano-Bozen", value: 20 }, { region: "Trento", value: 30 }, { region: "Valle d'Aosta", value: 40 }, { region: "Sud Sardegna", value: 50 }] };

  it("copertura dai dati: sigle, nomi alternativi e valori fuori geometria", () => {
    assert.deepEqual(coperturaProvince(map, provinceGeo), { n: 4, tot: 4, anno: 2023 });
  });

  it("tabella equivalente: tutte le righe del dato, Bolzano e Trento separate", () => {
    const doc = text(tabellaBlocco(map, null, "it"));
    const rows = [...doc.querySelectorAll("tbody tr")].map((tr) => [...tr.cells].map((c) => c.textContent));
    assert.equal(rows.length, 5);
    assert.ok(rows.some((r) => r[0] === "Bolzano-Bozen" && r[1] === "20"));
    assert.ok(rows.some((r) => r[0] === "Trento" && r[1] === "30"));
    assert.ok(rows.some((r) => r[0] === "Sud Sardegna" && r[1] === "50"));
    assert.equal(doc.querySelector("caption").textContent, "PIL per provincia · 2023");
  });

  it("la mappa si disegna con la geometria provinciale", () => inBrowser("", (w) => {
    const block = { ...map, title: "" };
    const el = renderBlock(block, { html, plot, width: 640, fmt: formatter("it"), geo: { geometrie: { province: "istat-province-2026" }, provinceGeo }, locale: "it" });
    const div = w.document.createElement("div");
    div.append(el);
    assert.ok(div.querySelector("svg"));
    assert.match(div.textContent, /4 province con dato su 4/);
    assert.match(div.textContent, /Valori senza area sulla mappa: Sud Sardegna/);
  }));
});

describe("anni dichiarati", () => {
  it("selettore: solo gli anni di KPI e classifica, dal più recente", () => {
    assert.deepEqual(anniSelezionabili(card.blocks), [2024, 2023, 2022, 2020]);
  });
  it("anno assente nella classifica: ultimo disponibile, dichiarato", () => {
    assert.deepEqual(annoBlocco(ranking, 2024), { anno: 2023, diverso: true });
    assert.deepEqual(annoBlocco(ranking, 2022), { anno: 2022, diverso: false });
    const doc = page("it");
    assert.equal(doc.querySelector('[data-ds-block="3"] h2').textContent, "Top province · 2023");
    assert.equal(doc.querySelector('[data-ds-block="3"] [data-ds-year-note]').textContent, "Anno mostrato: 2023. Il 2024 non è disponibile per le province.");
    assert.equal(page("en").querySelector('[data-ds-block="3"] [data-ds-year-note]').textContent, "Year shown: 2023. 2024 is not available for provinces.");
  });
  it("ogni blocco ha l'anno o il periodo nel titolo", () => {
    assert.deepEqual([...page("it").querySelectorAll("[data-ds-title]")].map((h) => h.textContent), ["Indicatori principali · 2024", "Italia · 2020–2024", "Furti per regione · 2024", "Top province · 2023", "Aumenti · primo e ultimo anno disponibili"]);
  });
  it("il selettore cambia KPI e classifica, non mappa e serie, e lo annuncia", () => mount("it", (doc, w) => {
    const select = doc.querySelector("[data-ds-year]");
    const map0 = doc.querySelector('[data-ds-block="2"] h2').textContent;
    select.value = "2022";
    select.dispatchEvent(new w.Event("change"));
    assert.equal(doc.querySelector('[data-ds-block="3"] h2').textContent, "Top province · 2022");
    assert.equal(doc.querySelectorAll('[data-ds-block="3"] tbody tr').length, 1);
    assert.match(doc.querySelector("[data-ds-live]").textContent, /Anno mostrato: 2024\. Il 2022 non è disponibile per questi indicatori\./);
    assert.equal(doc.querySelector('[data-ds-block="2"] h2').textContent, map0);
    assert.match(doc.querySelector('[data-ds-block="2"]').textContent, /Anno 2024, non segue la selezione/);
    select.value = "2023";
    select.dispatchEvent(new w.Event("change"));
    assert.equal(doc.querySelector("[data-ds-live]").textContent, "Anno mostrato: 2023.");
    assert.match(doc.querySelector("[data-ds-kpi]").textContent, /20/);
  }));
  it("serie: anni senza dato espliciti, linea interrotta, zero disegnato", () => {
    const s = serieCompleta(series.data);
    assert.deepEqual(s.vuoti, [2021, 2022]);
    assert.equal(s.data.length, 5);
    const rows = [...text(tabellaBlocco(series, null, "it")).querySelectorAll("tbody tr")].map((tr) => [...tr.cells].map((c) => c.textContent));
    assert.deepEqual(rows, [["2020", "10", "9"], ["2021", "nessun dato", "nessun dato"], ["2022", "nessun dato", "nessun dato"], ["2023", "20", "0"], ["2024", "30", "25"]]);
    return mount("it", (doc) => {
      const d = doc.querySelector('[data-ds-block="1"] g[aria-label="line"] path').getAttribute("d");
      assert.equal((d.match(/M/g) || []).length, 2, "due tratti");
    });
  });
});

describe("tabelle equivalenti", () => {
  it("didascalia, intestazioni con scope, contenitore raggiungibile da tastiera", () => {
    for (const b of [series, ranking, aumenti]) {
      const doc = text(tabellaBlocco(b, 2023, "it"));
      assert.equal(doc.querySelector("caption").textContent, titoloBlocco(b, 2023, "it"));
      assert.ok([...doc.querySelectorAll("thead th")].every((th) => th.scope === "col"));
      assert.equal(doc.querySelector("caption").tabIndex, 0);
      assert.equal(doc.querySelector(".dcl-table-scroll").tabIndex, -1);
    }
  });
  it("aumenti: colonna «Periodo» solo se il dato c'è in ogni riga", () => {
    const heads = (b, l) => [...text(tabellaBlocco(bloccoLocale(b, l), null, l)).querySelectorAll("thead th")].map((t) => t.textContent);
    assert.ok(!heads(aumenti, "it").includes("Periodo"));
    const con = { ...aumenti, data: aumenti.data.map((r) => ({ ...r, first_year: 2008, last_year: 2024 })) };
    assert.ok(heads(con, "it").includes("Periodo") && heads(con, "en").includes("Period"));
    assert.ok(!heads({ ...con, data: [con.data[0], aumenti.data[1]] }, "it").includes("Periodo"));
  });
  it("mappa: ricerca e filtro per paese; codici Eurostat con il nome del paese", () => {
    const righe = righeNuts3(map, NUTS3, "it");
    assert.equal(filtraNuts3(righe, "", "IT").length, 107);
    assert.deepEqual(filtraNuts3(righe, "itc11", "").map((r) => r.id), ["ITC11"]);
    assert.equal(filtraNuts3(righe, "ITC11", "FR").length, 0);
    assert.equal(righe.find((r) => r.paese === "EL").nome, "Grecia");
    assert.equal(righeNuts3(map, NUTS3, "en").find((r) => r.paese === "UK")?.nome, "United Kingdom");
    assert.equal(text(tabellaNuts3(map, righe.slice(0, 5), "it")).querySelectorAll("tbody tr").length, 5);
  });
  it("schede grafico/tabella: ruoli, frecce e una sola visibile", () => mount("it", (doc, w) => {
    const [a, b] = doc.querySelectorAll('[data-ds-block="1"] [role=tab]');
    assert.equal(a.getAttribute("aria-selected"), "true");
    a.dispatchEvent(new w.KeyboardEvent("keydown", { key: "ArrowRight" }));
    assert.equal(b.getAttribute("aria-selected"), "true");
    assert.equal(doc.getElementById(a.getAttribute("aria-controls")).hidden, true);
    assert.equal(doc.getElementById(b.getAttribute("aria-controls")).hidden, false);
  }));
});

describe("template", () => {
  it("un h1, sezioni h2, aside etichettato, nessun link ai file, mai «Aggiornamento»", () => {
    for (const locale of ["it", "en"]) {
      const doc = page(locale);
      assert.equal(doc.querySelectorAll("h1").length, 1);
      assert.ok(doc.querySelectorAll("h2").length >= 11);
      assert.ok(doc.querySelector("aside").getAttribute("aria-label"));
      assert.deepEqual([...doc.querySelectorAll("a")].filter((a) => /\.(parquet|csv|json)|storage\.googleapis/.test(a.href)), []);
      assert.doesNotMatch(doc.body.textContent, /Aggiornamento|Updated/);
    }
  });
  it("quattro date con le etichette approvate; «Consultato il» assente nell'HTML statico", () => {
    for (const [locale, labels, accessed] of [["it", ["Periodo dei dati", "Pipeline eseguita il", "Snapshot del sito"], "Consultato il"], ["en", ["Data period", "Pipeline run on", "Site snapshot"], "Accessed on"]]) {
      const doc = page(locale);
      const dts = [...doc.querySelectorAll("aside dt")].map((d) => d.textContent);
      for (const l of labels) assert.ok(dts.includes(l), l);
      assert.doesNotMatch(doc.body.textContent, new RegExp(accessed));
    }
  });
  it("licenza: stesso valore in cornici, metadati, metodo e citazione; stato di LIC/R8 nel banner", () => {
    for (const [locale, valore, titolo] of [["it", `${card.license} (dichiarata, non verificata)`, "Licenza: dichiarata, non verificata"], ["en", `${card.license} (declared, not verified)`, "Licence: declared, not verified"]]) {
      const doc = page(locale);
      assert.deepEqual([...doc.querySelectorAll('[data-field="card.license"]')].map((e) => e.textContent), [valore, valore]);
      assert.ok(doc.querySelector("[data-ds-cite-text]").textContent.includes(valore));
      assert.equal(doc.querySelector(".dcl-frame-notice-title").textContent, titolo);
    }
    const senza = page("it", { license: "" });
    assert.deepEqual([...senza.querySelectorAll('[data-field="card.license"]')].map((e) => e.textContent), ["non dichiarata", "non dichiarata"]);
    assert.equal(senza.querySelector(".dcl-frame-notice-title").textContent, "Licenza: non dichiarata");
  });
  it("lingua: descrizione, fonte e licenza inglesi marcate nella pagina italiana, porzione italiana marcata in entrambe", () => {
    const it = page("it");
    assert.equal(it.querySelector(".dcl-lead").lang, "en");
    assert.equal(it.querySelector('[data-field="card.license"] > span').lang, "en");
    assert.equal(it.querySelector('[data-field="card.license"] span span').lang, "it");
    const en = page("en");
    assert.equal(en.querySelector(".dcl-lead").lang, "");
    const span = en.querySelector('[data-field="card.license"] span');
    assert.deepEqual([span.lang, span.textContent], ["it", "Decisione 2011/833/UE"]);
    assert.equal(valoreMarcato("CC-BY", null, null, "it"), "CC-BY");
  });
  it("scheda senza lingua dichiarata: il build si ferma", () => {
    assert.throws(() => renderDatasetPage("it", data({ slug: "sconosciuta" })), /lingua non dichiarata/);
  });
  it("note sulla media UE accanto a KPI e serie; copertura e avvertenze accanto alle classifiche", () => {
    const T = DETAIL_TEXT.it;
    const doc = page("it");
    const note = (i) => doc.querySelector(`[data-ds-block="${i}"] .dcl-ds-notes`)?.textContent ?? "";
    assert.ok(note(0).includes(T.media) && note(1).includes(T.media));
    assert.ok(note(4).includes(T.aumenti) && note(4).includes(T.soloConDato) && note(4).includes("Aree con dato: 3 su 1475, anno 2024"));
    assert.match(doc.querySelector('[data-ds-block="2"] .dcl-ds-frame-head').textContent, /Italia: 2 aree NUTS 3 su 107 con dato nel 2024/);
  });
  it("valori non disegnati: nota sotto la mappa, solo se ce ne sono", () => {
    for (const [l, atteso] of [["it", "1 valore del 2024 non compare sulla mappa: 1 non è attribuito a un'area specifica."], ["en", "1 value for 2024 does not appear on the map: 1 is not assigned to a specific region."]]) {
      assert.equal(page(l).querySelector('[data-ds-block="2"] .dcl-ds-notes [data-ds-not-drawn]').textContent, atteso);
    }
    const senza = data();
    senza.copertura[2] = { ...senza.copertura[2], nonDisegnati: { totale: 0 } };
    assert.ok(!renderDatasetPage("it", senza).includes("data-ds-not-drawn"));
  });
  it("il testo dei dati non diventa codice della pagina", () => {
    const md = renderDatasetPage("it", data({ name: "a ${1+1} <b>" })).split("```js")[0].replace(/^---[\s\S]*?---/, "");
    assert.ok(!md.includes("${") && !md.includes("<b>"));
  });
});

describe("citazione", () => {
  const cite = (clipboard, fn) => inBrowser(page("it").body.innerHTML, async (w) => {
    mountCitation({ locale: "it", root: w.document, clipboard, now: new Date(2026, 11, 23) });
    const box = w.document.querySelector("[data-ds-cite]");
    box.querySelector("button").click();
    await new Promise((r) => setTimeout(r, 0));
    return fn(box, w);
  });
  it("copia il testo con la data di consultazione e annuncia l'esito", async () => {
    let copied = "";
    await cite({ writeText: async (t) => { copied = t; } }, (box) => {
      assert.equal(box.querySelector("[role=status]").textContent, "Copiato");
      assert.match(copied, /Consultato il 23 dicembre 2026\.$/);
    });
  });
  it("appunti negati o assenti: errore annunciato, testo selezionato, mai «Copiato»", async () => {
    for (const clipboard of [{ writeText: async () => { throw new Error("negato"); } }, undefined]) {
      await cite(clipboard, (box, w) => {
        assert.equal(box.querySelector("[role=status]").textContent, "Copia non riuscita: seleziona il testo");
        assert.equal(box.querySelector("button").textContent, "Copia");
        assert.match(String(w.getSelection()), /DataCivicLab \(2026\)/);
      });
    }
  });
});

describe("valori con dato ma senza area", () => {
  const b = (codici, year = 2024) => ({ type: "map", level: "nuts3", year, data: codici.map((region) => ({ region, value: 1 })) });
  const quattro = ["DEG0Q", "DEG0R", "ES703", "FRY10", "PT200", "PT300", "ITZZZ", "FRZZZ", "ITC11"];
  it("quattro motivi, somma uguale al totale, testo approvato IT/EN", () => {
    const c = nonDisegnati(b(quattro), NUTS3);
    assert.deepEqual(c, { totale: 8, altraEdizione: 2, esclusi: 2, fuori: 2, nonAttribuiti: 2, ignoti: [] });
    assert.equal(testoNonDisegnati(c, 2024, "it"), "8 valori del 2024 non compaiono sulla mappa: 2 usano codici di un'altra edizione NUTS, 2 riguardano territori non inclusi nei confini utilizzati, 2 riguardano aree fuori dall'inquadratura e 2 non sono attribuiti a un'area specifica.");
    assert.equal(testoNonDisegnati(c, 2024, "en"), "8 values for 2024 do not appear on the map: 2 use codes from another NUTS edition, 2 refer to territories not included in the boundaries used, 2 refer to regions outside the map frame and 2 are not assigned to a specific region.");
  });
  it("singolare, motivi a zero omessi, anno diverso, nessun valore", () => {
    const c = nonDisegnati(b(["DEG0Q", "ES703", "PT200"], 2022), NUTS3);
    assert.equal(testoNonDisegnati(c, 2022, "it"), "3 valori del 2022 non compaiono sulla mappa: 1 usa un codice di un'altra edizione NUTS, 1 riguarda un territorio non incluso nei confini utilizzati e 1 riguarda un'area fuori dall'inquadratura.");
    assert.equal(testoNonDisegnati(c, 2022, "en"), "3 values for 2022 do not appear on the map: 1 uses a code from another NUTS edition, 1 refers to a territory not included in the boundaries used and 1 refers to a region outside the map frame.");
    assert.equal(testoNonDisegnati(nonDisegnati(b(["ITC11"]), NUTS3), 2024, "it"), "");
  });
  it("codice sconosciuto nei dati: avviso con il codice, nessuna nota, pagina e altri blocchi presenti", () => {
    const avvisi = [];
    const conti = conteggiPerNota("prova", b(["XX999", "ITZZ1", "ITZZZ"]), NUTS3, (t) => avvisi.push(t));
    assert.equal(conti, null);
    assert.equal(avvisi.length, 1);
    assert.match(avvisi[0], /^\n(?:::warning::|! )prova: .*XX999, ITZZ1\./, "a inizio riga");
    const c = nonDisegnati(b(["XX999", "ITZZZ"]), NUTS3);
    assert.deepEqual([c.totale, c.nonAttribuiti, c.ignoti], [2, 1, ["XX999"]], "nessuna categoria predefinita");
    for (const locale of ["it", "en"]) {
      const d = data();
      const intera = renderDatasetPage(locale, d);
      d.copertura[2] = { ...d.copertura[2], nonDisegnati: null };
      const senza = renderDatasetPage(locale, d);
      assert.ok(intera.includes("data-ds-not-drawn") && !senza.includes("data-ds-not-drawn"));
      const conta = (s) => (s.match(/data-ds-block=/g) || []).length;
      assert.equal(conta(senza), conta(intera));
    }
  });
  it("codici tutti noti: nessun avviso", () => {
    const avvisi = [];
    assert.equal(conteggiPerNota("prova", b(quattro), NUTS3, (t) => avvisi.push(t)).totale, 8);
    assert.deepEqual(avvisi, []);
  });
  it("elenchi versionati coerenti; ogni incoerenza è un errore", () => {
    assert.deepEqual(incoerenzeElenchi(NUTS3), []);
    assert.deepEqual([ALTRA_EDIZIONE.length, TERRITORI_ESCLUSI.length], [40, 12]);
    assert.equal(NUTS3.features.length + TERRITORI_ESCLUSI.length, 1514, "geometria + esclusioni = unità NUTS 2021");
    assert.deepEqual(incoerenzeElenchi(NUTS3, { A: ["XX1", "XX1"], B: [] }), ["XX1: ripetuto in A"]);
    assert.deepEqual(incoerenzeElenchi(NUTS3, { A: ["XX1"], B: ["XX1"] }), ["XX1: in A e in B"]);
    assert.deepEqual(incoerenzeElenchi(NUTS3, { A: ["ITC11"], B: [] }), ["ITC11: in A ma presente nella geometria"]);
  });
});

// Difetti trovati con NVDA il 23/12/2026.
describe("lettore di schermo: regressioni", () => {
  it("la zona degli avvisi, anche vuota, non è mai tolta dall'albero di accessibilità", () => {
    const css = readFileSync("src/shell.css", "utf-8");
    const regole = [...css.matchAll(/\.dcl-ds-live[^{]*\{([^}]*)\}/g)].map((m) => m[1]);
    assert.ok(regole.length >= 2);
    for (const r of regole) assert.doesNotMatch(r, /display:\s*none|visibility:\s*hidden/);
    for (const l of ["it", "en"]) assert.equal(page(l).querySelectorAll(".dcl-ds-live[role=status]:not([hidden])").length, 2);
  });
  it("il primo cambio di anno scrive l'avviso completo", () => {
    const casi = [["it", "Anno mostrato: 2023."], ["en", "Year shown: 2023."]];
    return casi.reduce((p, [l, atteso]) => p.then(() => mount(l, (doc, w) => {
      const select = doc.querySelector("[data-ds-year]");
      assert.equal(doc.querySelector("[data-ds-live]").textContent, "");
      select.value = "2023";
      select.dispatchEvent(new w.Event("change"));
      assert.equal(doc.querySelector("[data-ds-live]").textContent, atteso);
    })), Promise.resolve());
  });
  it("«Copiato»: a ogni pressione il testo dell'avviso cambia, anche a pressioni ravvicinate", () => inBrowser(page("it").body.innerHTML, async (w) => {
    mountCitation({ locale: "it", root: w.document, clipboard: { writeText: async () => {} } });
    const [button, status] = ["button", "[role=status]"].map((q) => w.document.querySelector(`[data-ds-cite] ${q}`));
    let prima = status.textContent;
    for (let i = 0; i < 5; i++) {
      button.click();
      await new Promise((r) => setTimeout(r, 0));
      assert.notEqual(status.textContent, prima);
      assert.equal(status.textContent.trim(), "Copiato");
      prima = status.textContent;
    }
  }));
  it("tabelle: il focus è sulla didascalia, mai sul contenitore con tutte le righe", () => mount("it", (doc) => {
    const scroll = [...doc.querySelectorAll(".dcl-table-scroll")];
    assert.ok(scroll.length >= 5);
    for (const s of scroll) {
      assert.equal(s.getAttribute("tabindex"), "-1");
      assert.equal(s.querySelectorAll('[tabindex="0"]').length, 1);
      assert.equal(s.querySelector("caption").tabIndex, 0);
    }
    assert.equal(doc.querySelectorAll('[data-ds-block="2"] tbody tr').length, areeNuts3(NUTS3).length);
    assert.ok([...doc.querySelectorAll('[data-ds-block="2"] thead th')].every((th) => th.scope === "col"));
  }));
  for (const [l, nome] of [["it", "Legenda: Furti"], ["en", "Legend: Thefts"]]) it(`mappa e legenda hanno nomi diversi, la legenda con i suoi valori (${l})`, () => mount(l, (doc) => {
    const nomi = [...doc.querySelectorAll('[data-ds-block="2"] svg[role=img]')].map((s) => s.getAttribute("aria-label"));
    assert.equal(nomi.length, 2);
    assert.equal(nomi.filter((n) => n === doc.querySelector('[data-ds-block="2"] h2').textContent).length, 1);
    const legenda = nomi.find((n) => n.startsWith(nome));
    assert.match(legenda ?? "", /, -?\d/);
  }));
  it("cambio di scheda: prima lo stato, poi il focus; frecce ravvicinate e focus spostato altrove", () => mount("it", async (doc, w) => {
    const [a, b] = doc.querySelectorAll('[data-ds-block="1"] [role=tab]');
    const premi = (t, key) => t.dispatchEvent(new w.KeyboardEvent("keydown", { key }));
    const dopo = () => new Promise((r) => setTimeout(r, 200));
    a.focus();
    premi(a, "ArrowRight");
    assert.equal(b.getAttribute("aria-selected"), "true");
    assert.equal(doc.activeElement, a);
    await dopo();
    assert.equal(doc.activeElement, b);
    // Due frecce prima che il focus si sposti: avanti e indietro.
    premi(b, "ArrowLeft");
    premi(b, "ArrowRight");
    await dopo();
    assert.equal(b.getAttribute("aria-selected"), "true");
    assert.equal(doc.activeElement, b);
    // Il focus uscito dalle schede non viene ripreso.
    premi(b, "ArrowLeft");
    const altrove = doc.querySelector("[data-ds-year]");
    altrove.focus();
    await dopo();
    assert.equal(doc.activeElement, altrove);
    assert.equal(a.getAttribute("aria-selected"), "true");
  }));
  it("schema: la tabella ha un nome e le celle vuote un testo", () => {
    for (const [l, vuoto] of [["it", "non indicato"], ["en", "not specified"]]) {
      const doc = page(l, { dictionary: [{ name: "geo", type: "VARCHAR", role: "", semantic_type: "", description: "" }] });
      const tab = doc.querySelector(".dcl-ds-schema table");
      assert.equal(tab.caption.textContent, doc.getElementById("dcl-ds-schema").textContent);
      assert.deepEqual([...tab.tBodies[0].rows[0].cells].map((c) => c.textContent), ["geo", "VARCHAR", vuoto, vuoto, "—"]);
    }
  });
});

describe("citazione: ogni elemento viene dal suo campo", () => {
  const cita = (locale, over = {}, extra = {}) => text(renderDatasetPage(locale, { ...data(over), ...extra }).split("```js")[0].replace(/^---[\s\S]*?---/, "")).querySelector("[data-ds-cite-text]").textContent;
  for (const locale of ["it", "en"]) {
    it(`cambia solo al cambiare del campo (${locale})`, () => {
      const base = cita(locale);
      const d = locale === "it" ? ["1 marzo 2031", "2 aprile 2030"] : ["1 March 2031", "2 April 2030"];
      const casi = [
        ["snapshotAt", {}, { snapshotAt: "2031-03-01T12:00:00Z" }, ["(2031)", d[0]]],
        ["name", { name: "NomeIT", name_en: "NameEN" }, {}, [locale === "it" ? "NomeIT" : "NameEN"]],
        ["slug", { slug: "istat_pil_territoriale", license: "" }, {}, ["[istat_pil_territoriale]"]],
        ["source", { source: "FonteX" }, {}, ["FonteX"]],
        ["registry_source", { registry_source: "CatalogoX" }, {}, ["CatalogoX"]],
        ["url_slug", { url_slug: "slug-x" }, {}, [`https://explorer.dataciviclab.org${locale === "it" ? "/catalogo/" : "/en/catalog/"}slug-x`]],
        ["license", { license: "LicenzaX" }, {}, ["LicenzaX"]],
        ["period", { period: { start: 1901, end: 1902 } }, {}, ["1901–1902"]],
        ["run.finished_at", { run: { finished_at: "2030-04-02T10:00:00Z" } }, {}, [d[1]]],
      ];
      for (const [campo, over, extra, attesi] of casi) {
        const t = cita(locale, over, extra);
        for (const a of attesi) assert.ok(t.includes(a) && !base.includes(a), `${campo}: ${a}`);
      }
    });
  }
  it("pipeline e snapshot in UTC, qualunque sia il fuso di chi costruisce o legge", () => {
    const prima = process.env.TZ;
    try {
      for (const tz of ["Pacific/Kiritimati", "America/Los_Angeles", "UTC"]) {
        process.env.TZ = tz;
        const t = cita("it", { run: { finished_at: "2026-12-20T23:59:00Z" } }, { snapshotAt: "2026-12-31T23:59:00Z" });
        assert.ok(t.includes("(2026)") && t.includes("20 dicembre 2026") && t.includes("31 dicembre 2026"), tz);
      }
    } finally {
      if (prima === undefined) delete process.env.TZ; else process.env.TZ = prima;
    }
  });
});

const CARDS = "src/data/cards.json";
describe("dati veri dei due dataset", { skip: !existsSync(CARDS) && "snapshot non installato" }, () => {
  const cards = existsSync(CARDS) ? JSON.parse(readFileSync(CARDS, "utf-8")) : {};
  it("Eurostat: ogni riga della tabella della mappa ha il valore di cards.json o «nessun dato»", () => {
    const b = cards["eurostat-crime-nuts3"].blocks.find((x) => x.type === "map");
    const valori = new Map(b.data.map((r) => [r.region, r.value]));
    const righe = righeNuts3(b, NUTS3, "it");
    assert.equal(righe.length, 1475);
    for (const r of righe) assert.equal(r.value, valori.get(r.id), r.id);
    const c = coperturaNuts3(b, NUTS3);
    const nd = nonDisegnati(b, NUTS3);
    // Conteggio indipendente: righe con valore il cui codice non è tra le aree disegnate.
    const disegnate = new Set(righe.map((r) => r.id));
    assert.equal(nd.totale, b.data.filter((r) => r.value !== null && !disegnate.has(r.region)).length);
    assert.equal(nd.altraEdizione + nd.esclusi + nd.fuori + nd.nonAttribuiti + nd.ignoti.length, nd.totale);
    assert.equal(c.n + nd.totale, b.data.length, "disegnate con dato + non disegnate = righe");
    assert.equal(c.italia.tot, 107);
    assert.equal(c.italia.n, b.data.filter((r) => /^IT(?!ZZZ)/.test(r.region) && r.value !== null).length);
  });
  it("serie: i valori presenti sono quelli di cards.json, i mancanti restano mancanti", () => {
    for (const slug of ["eurostat-crime-nuts3", "istat-pil-territoriale"]) {
      const b = cards[slug].blocks.find((x) => x.type === "series");
      const { data: full, vuoti } = serieCompleta(b.data);
      assert.deepEqual(full.filter((p) => !vuoti.includes(p.x)), b.data);
    }
  });
});

describe("paesi nella media UE nella tabella della serie", () => {
  const con = (n) => ({ ...series, data: series.data.map((p, i) => (n[i] === null || n[i] === undefined ? p : { ...p, n: n[i] })) });
  const tab = (block, locale) => {
    const doc = text(tabellaBlocco(bloccoLocale(block, locale), null, locale));
    const testi = (sel, root = doc) => [...root.querySelectorAll(sel)].map((e) => e.textContent);
    return { heads: testi("thead th"), rows: [...doc.querySelectorAll("tbody tr")].map((r) => testi("th,td", r)) };
  };
  for (const [locale, head, noData] of [["it", "Paesi nella media UE", "nessun dato"], ["en", "Countries in the EU average", "no data"]]) {
    it(`presente: ultima colonna, un numero per anno, anni mancanti senza zero (${locale})`, () => {
      const { heads, rows } = tab(con([13, 27, 25]), locale);
      assert.equal(heads.length, 4);
      assert.equal(heads.at(-1), head);
      assert.deepEqual(rows.map((r) => [r[0], r.at(-1)]), [["2020", "13"], ["2021", noData], ["2022", noData], ["2023", "27"], ["2024", "25"]]);
    });
    it(`parziale: il punto senza conteggio dice «${noData}» (${locale})`, () => {
      assert.deepEqual(tab(con([13, null, 25]), locale).rows.map((r) => r.at(-1)), ["13", noData, noData, noData, "25"]);
    });
    it(`assente: tabella identica a prima (${locale})`, () => {
      const { heads, rows } = tab(series, locale);
      assert.ok(!heads.includes(head));
      assert.ok(heads.length === 3 && rows.every((r) => r.length === 3));
    });
  }
  it("solo per la media UE: un'altra seconda linea o nessuna non mostra la colonna", () => {
    const altra = { ...con([1, 2, 3]), secondary_label: "Media paese", secondary_label_en: "Country average" };
    for (const locale of ["it", "en"]) {
      assert.equal(tab(altra, locale).heads.length, 3);
      assert.equal(tab({ ...altra, secondary_label: "", secondary_label_en: "" }, locale).heads.length, 2);
    }
  });
});

describe("series_by: tabella equivalente e griglia anni × gruppo", () => {
  const seriesBy = {
    type: "series_by",
    title: "Per tecnologia",
    x_label: "Anno",
    y_label: "LCOE",
    y_format: "num",
    dimension_label: "Tecnologia",
    groups: ["eolico", "solare"],
    data: [
      { x: 2024, group: "eolico", y: 9 },
      { x: 2024, group: "solare", y: 4 },
      { x: 2025, group: "eolico", y: 7 },
    ],
  };

  it("griglia completa: il gruppo senza dato nell'anno resta null, non zero", () => {
    const { data, years, vuoti } = serieByCompleta(seriesBy.data);
    assert.deepEqual(years, [2024, 2025]);
    assert.deepEqual(data, [
      { x: 2024, group: "eolico", y: 9 },
      { x: 2024, group: "solare", y: 4 },
      { x: 2025, group: "eolico", y: 7 },
      { x: 2025, group: "solare", y: null },
    ]);
    assert.deepEqual(vuoti, [{ x: 2025, group: "solare" }]);
  });

  it("tabella equivalente: una colonna per gruppo e «nessun dato» dove manca", () => {
    const doc = text(tabellaBlocco(bloccoLocale(seriesBy, "it"), null, "it"));
    const testi = (sel, root = doc) => [...root.querySelectorAll(sel)].map((e) => e.textContent);
    assert.deepEqual(testi("thead th"), ["Anno", "eolico", "solare"]);
    assert.deepEqual([...doc.querySelectorAll("tbody tr")].map((r) => testi("th,td", r)), [
      ["2024", "9", "4"],
      ["2025", "7", "nessun dato"],
    ]);
    assert.match(doc.querySelector("caption").textContent, /Per tecnologia · 2024–2025/);
  });

  it("non entra nel selettore anno (è già temporale)", () => {
    assert.deepEqual(anniSelezionabili([seriesBy]), []);
  });

  it("renderBlock non lascia il blocco non supportato", async () => {
    const out = await inBrowser('<div id="host"></div>', (w) => {
      const host = w.document.getElementById("host");
      host.append(renderBlock(seriesBy, { html, plot, width: 600, fmt: (v) => String(v), locale: "it" }));
      return host.innerHTML;
    });
    assert.match(out, /<svg/);
    assert.doesNotMatch(out, /non supportato/);
  });
});

describe("KPI con delta che arrotonda a zero", () => {
  it("non produce «+-0,0%»: il delta è 0, non -0", () => {
    const block = {
      type: "kpi",
      items: [{
        label: "Produzione",
        value: 263229.315,
        format: "num",
        delta: true,
        series: [{ x: 2000, y: 263292.679 }, { x: 2024, y: 263229.315 }],
      }],
    };
    const delta = celleKpi(block, null).find((c) => c.format === "deltaPct");
    assert.equal(Object.is(delta.value, -0), false);
    assert.equal(delta.value, 0);
    assert.equal(formatter("it")(delta.value, "deltaPct"), "+0,0%");
  });
});
