/**
 * Valori attesi dei controlli nel browser (`scripts/verifica/attese.mjs`): un
 * controllo che resta verde su una pagina sbagliata è peggio di nessun controllo,
 * quindi ogni regola ha il suo caso errato. Senza rete; solo la visibilità
 * usa un browser, e senza un browser quei casi risultano saltati.
 */
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { avviaSePresente } from "../scripts/verifica/browser.js";
import { problemiVista, vistaAttesa } from "../scripts/verifica/vista.mjs";
import { chiudi, inventario, NonCompletato, variantiAttese, verificaCopertura } from "../scripts/verifica/schede.mjs";
import { MIGRATED } from "../src/import/i18n/routes.js";
import { anniAttesi, annoSchedaSemplice, graficoAtteso, leggiNumero, mostra, periodoAtteso, problemiBlocco, problemiFonte, problemiGrafico, problemiParita, problemiSchedaSemplice, regioniAttese } from "../scripts/verifica/attese.mjs";
import { DETAIL_TEXT, bloccoLocale, formatter, tabellaBlocco, titoloBlocco } from "../src/import/dataset-detail.js";
import { celleKpi } from "../src/import/blocks.js";

/** Ciò che il browser leggerebbe da una tabella generata dalla pagina. */
function leggiTabella(html) {
  const testo = (s) => s.replace(/<[^>]+>/g, "").replace(/&#(\d+);/g, (_, c) => String.fromCharCode(c)).replace(/\s+/g, " ").trim();
  const righe = [...html.matchAll(/<tr>(.*?)<\/tr>/gs)].map((r) => [...r[1].matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/gs)].map((c) => testo(c[1])));
  return { didascalia: testo(html.match(/<caption[^>]*>(.*?)<\/caption>/s)?.[1] ?? ""), teste: righe[0], righe: righe.slice(1) };
}
const pagina = (block, locale = "it", scelto = null) => {
  const b = bloccoLocale(block, locale);
  return { titolo: titoloBlocco(b, scelto, locale), grafici: 1, tabella: leggiTabella(tabellaBlocco(b, scelto, locale)), note: { numero: 0, nonDisegnati: "" } };
};
const con = (visto, cambia) => {
  const copia = structuredClone(visto);
  cambia(copia);
  return copia;
};

const SERIE = {
  type: "series", title: "Spesa", title_en: "Spending", y_label: "Spesa", y_format: "euroCompact", secondary_label: "Media UE", secondary_label_en: "EU average",
  data: [{ x: 2020, y: 1234567890, s: 5 }, { x: 2021, y: -2500000, s: null }, { x: 2023, y: 0, s: 7 }],
};
const CLASSIFICA = {
  type: "ranking", title: "Prime", title_en: "Top", year: 2024, dimension_label: "Provincia", measure_label: "Valore", measure_format: "pct",
  data: [{ year: 2023, label: "Roma", value: 12.34 }, { year: 2024, label: "Milano", value: 50 }, { year: 2024, label: "Napoli", value: 40.06 }],
};
const REGIONI = {
  type: "map", level: "regioni", title: "Mappa", title_en: "Map", year: 2024, dimension_label: "Regione", measure_label: "Valore", measure_format: "mlnEur",
  data: [{ region: "Lazio", value: 1000 }, { region: "Provincia Autonoma di Trento", value: 20 }, { region: "Provincia Autonoma di Bolzano", value: 30 }],
};
const NUTS3 = { type: "map", level: "nuts3", title: "Aree", year: 2024, measure_format: "num", data: [{ region: "ITI43", value: 10 }, { region: "XX999", value: 3 }] };
const vistaNuts3 = {
  titolo: "Aree · 2024", grafici: 1, note: { nonDisegnati: "1 valore del 2024 non compare sulla mappa: …" },
  tabella: { didascalia: "Aree · 2024", teste: ["Codice", "Area", "Paese", "Valore"], righe: [["ITI43", "Roma", "Italia", "10"], ["ITI44", "Latina", "Italia", "nessun dato"]] },
};

describe("numeri letti dalla pagina", () => {
  it("riconosce ogni formato delle pagine, nelle due lingue", () => {
    const valori = { num: [0, 7, -1234567], euroCompact: [1228171821789, -5300000, 950], mlnEur: [2193450], pct: [12.34, -0.06], deltaPct: [-28.04, 108.3] };
    for (const locale of ["it", "en"]) {
      for (const [formato, lista] of Object.entries(valori)) {
        for (const v of lista) {
          const testo = formatter(locale)(v, formato);
          assert.ok(mostra(testo, v, locale, formato), `${locale} ${formato} ${testo} = ${v}`);
          assert.ok(!mostra(testo, v * 1.2 + 1, locale, formato), `${locale} ${formato} ${testo} ≠ ${v * 1.2 + 1}`);
        }
      }
    }
  });
  it("confronta entro l'arrotondamento mostrato, non oltre", () => {
    assert.ok(mostra("€ 1,2 Mld", 1234567890, "it", "euroCompact"));
    assert.ok(!mostra("€ 1,2 Mld", 1260000000, "it", "euroCompact"));
    assert.deepEqual(leggiNumero("€1,228.2bn", "en", "euroCompact"), { valore: 1228.2e9, tolleranza: 0.05e9 });
  });
  it("un dato assente non è zero e zero non è un dato assente", () => {
    assert.ok(mostra(DETAIL_TEXT.it.noData, null));
    assert.ok(!mostra("0", null));
    assert.ok(!mostra(DETAIL_TEXT.it.noData, 0));
    assert.ok(mostra("0", 0));
    assert.ok(!mostra("", null), "una cella vuota non dichiara l'assenza");
  });
  it("l'unità fa parte del valore", () => {
    assert.ok(!mostra("17,0", 17, "it", "pct"));
    assert.ok(mostra("17,0%", 17, "it", "pct"));
    for (const [testo, formato, locale] of [["17%", "num"], ["1.000", "mlnEur"], ["1.000 mln €", "num"], ["1,2 Mld", "euroCompact"], ["€ 1,2 Mln Mld", "euroCompact"], ["28,0%", "deltaPct"], ["€1.2bn", "euroCompact", "it"], ["€ 1,2 Mld", "euroCompact", "en"], ["17", "gradi"]]) {
      assert.equal(leggiNumero(testo, locale ?? "it", formato), null, `${testo} non è ${formato}`);
    }
  });
});

describe("scrittura dei numeri nelle due lingue", () => {
  it("un dato assente è scritto nella lingua della pagina", () => {
    for (const [locale, giusto, sbagliato] of [["it", "nessun dato", "no data"], ["en", "no data", "nessun dato"]]) {
      assert.equal(mostra(giusto, null, locale), true);
      assert.equal(mostra("—", null, locale), true);
      assert.equal(mostra(sbagliato, null, locale), false);
    }
  });
  const validi = {
    it: [["0", 0], ["7", 7], ["1234", 1234], ["1.234", 1234], ["12.345", 12345], ["1.234.567", 1234567], ["-1.234", -1234], ["\u22127", -7], ["17,9%", 17.9, "pct"], ["-0,1%", -0.1, "pct"], ["1234,5%", 1234.5, "pct"], ["+108,3%", 108.3, "deltaPct"], ["-28,0%", -28, "deltaPct"], ["2.193.450 mln €", 2193450, "mlnEur"], ["€ 950", 950, "euroCompact"], ["€ -5,3 Mln", -5.3e6, "euroCompact"], ["€ 1.228,2 Mld", 1228.2e9, "euroCompact"], ["€ 1000,0 Mln", 1e9, "euroCompact"]],
    en: [["0", 0], ["7", 7], ["1,234", 1234], ["12,345", 12345], ["1,234,567", 1234567], ["-1,234", -1234], ["17.9%", 17.9, "pct"], ["1,234.5%", 1234.5, "pct"], ["+108.3%", 108.3, "deltaPct"], ["€2,193,450 m", 2193450, "mlnEur"], ["€950", 950, "euroCompact"], ["€-5.3m", -5.3e6, "euroCompact"], ["€1,228.2bn", 1228.2e9, "euroCompact"]],
  };
  it("accetta ogni scrittura legittima", () => {
    for (const [l, casi] of Object.entries(validi)) {
      for (const [testo, valore, formato] of casi) assert.ok(mostra(testo, valore, l, formato), `${l} ${testo}`);
    }
  });
  it("accetta ciò che la pagina scrive, per ogni ordine di grandezza", () => {
    for (const l of ["it", "en"]) {
      for (const formato of ["num", "pct", "deltaPct", "mlnEur", "euroCompact"]) {
        for (let e = -2; e <= 13; e += 1) {
          for (const c of [1, 1.005, 4.567, 9.9949, 9.99999]) {
            for (const v of [c * 10 ** e, -c * 10 ** e]) assert.ok(mostra(formatter(l)(v, formato), v, l, formato), `${l} ${formato} ${v} → ${formatter(l)(v, formato)}`);
          }
        }
      }
    }
  });
  it("rifiuta separatori ripetuti, fuori posto o dell'altra lingua", () => {
    assert.ok(!mostra("17,,999%", 17, "it", "pct"));
    assert.ok(!mostra("17..999%", 17, "en", "pct"));
    const errati = {
      it: [["1..234"], ["1.23"], ["1.2345"], ["12345"], ["1,234,567"], ["1 234"], [".123"], ["123."], ["0.123"], ["0123"], ["1.234,"], ["--7"], ["7-"], ["7 8"], ["1e3"], ["NaN"], ["Infinity"], ["17,5"], ["17.9%", "pct"], ["17,%", "pct"], [",9%", "pct"], ["17,9,9%", "pct"], ["17,99%", "pct"], ["17%", "pct"], ["17,9%%", "pct"], ["1,234.5%", "pct"], ["€ 1.2 Mld", "euroCompact"], ["€ 1,,2 Mld", "euroCompact"], ["€ 1 Mld", "euroCompact"], ["€ 1,2", "euroCompact"], ["€€ 950", "euroCompact"]],
      en: [["1,,234"], ["1,23"], ["1234"], ["1.234.567"], ["1,2345"], [",123"], ["0,123"], ["17.5"], ["17,9%", "pct"], ["17.9.9%", "pct"], ["17.%", "pct"], ["1.234,5%", "pct"], ["€1,2bn", "euroCompact"], ["€1..2bn", "euroCompact"], ["€1bn", "euroCompact"]],
    };
    for (const [l, casi] of Object.entries(errati)) for (const [testo, formato] of casi) assert.equal(leggiNumero(testo, l, formato), null, `${l} «${testo}» ${formato ?? "num"}`);
  });
  it("una nota illeggibile sui valori senza area è un errore", () => {
    for (const nota of ["1,,0 valori", "valori"]) assert.match(problemiBlocco(NUTS3, con(vistaNuts3, (v) => { v.note.nonDisegnati = nota; })).join(), /la nota ne dichiara NaN/);
  });
});

describe("grafici", () => {
  it("segni attesi dai dati della scheda, non dal disegno", () => {
    assert.deepEqual(graficoAtteso(SERIE), { tipo: "dot", minimo: 3, linee: 2 });
    assert.equal(graficoAtteso(CLASSIFICA), null, "classifica in tabella");
    assert.deepEqual(graficoAtteso({ ...CLASSIFICA, view: "bars" }, 2023), { tipo: "bar", minimo: 1 });
    assert.deepEqual(graficoAtteso({ ...CLASSIFICA, view: "bars", data: [{ year: 2024, label: "A", value: 0 }, { year: 2024, label: "B", value: 2 }] }), { tipo: "bar", minimo: 1 });
    assert.equal(graficoAtteso(REGIONI).minimo, 2);
    assert.equal(graficoAtteso(NUTS3).minimo, 2);
  });
  it("meno segni del previsto, linee assenti o grafico assente", () => {
    const visto = { svg: true, visibili: 3, nascosti: 0, linee: 2, motivi: [], coperti: [], nota: "" };
    assert.deepEqual(problemiGrafico(graficoAtteso(SERIE), visto), []);
    assert.match(problemiGrafico(graficoAtteso(SERIE), { ...visto, visibili: 2 }).join(), /2 segni visibili.*3 attesi/);
    assert.match(problemiGrafico(graficoAtteso(SERIE), { ...visto, linee: 1 }).join(), /1 linee visibili.*2 attese/);
    assert.deepEqual(problemiGrafico(graficoAtteso(SERIE), null), ["grafico non disegnato"]);
    assert.deepEqual(problemiGrafico(graficoAtteso(NUTS3), { ...visto, visibili: 1, nota: "1 valore" }), []);
    assert.match(problemiGrafico(graficoAtteso(NUTS3), { ...visto, visibili: 1 }).join(), /almeno 2/);
  });

  it("una classifica tutta a zero non chiede segni, ma tabella e valori sì", () => {
    const zero = { ...CLASSIFICA, view: "bars", data: [{ year: 2024, label: "Milano", value: 0 }, { year: 2024, label: "Napoli", value: 0 }] };
    const visto = { svg: true, visibili: 0, nascosti: 0, linee: 0, motivi: [], coperti: [], nota: "" };
    assert.deepEqual(problemiGrafico(graficoAtteso(zero), visto), []);
    assert.deepEqual(problemiGrafico(graficoAtteso(zero), null), ["grafico non disegnato"]);
    assert.match(problemiGrafico(graficoAtteso({ ...zero, data: [...zero.data, { year: 2024, label: "Roma", value: 3 }] }), visto).join(), /0 segni visibili.*almeno 1/);
    assert.match(problemiGrafico(graficoAtteso(NUTS3), { ...visto, nota: "2 valori" }).join(), /0 segni visibili.*almeno 1/, "una nota della pagina non azzera i segni attesi");
    assert.deepEqual(problemiBlocco(zero, pagina(zero)), []);
    assert.match(problemiBlocco(zero, con(pagina(zero), (v) => { v.tabella.righe[1][2] = "1,0%"; })).join(), /classifica diversa dalla scheda/);
    assert.match(problemiBlocco(zero, con(pagina(zero), (v) => { v.tabella.righe.pop(); })).join(), /1 righe in classifica, 2 attese/);
  });

  describe("avvio del browser per i test", () => {
    const errore = (m) => async () => { throw new Error(m); };
    const manca = "browserType.launch: Executable doesn't exist at /x/chrome";
    it("nessun browser installato: `null`, e i test si saltano", async () => {
      assert.equal(await avviaSePresente({ scelto: null, lancia: errore(manca), cerca: () => undefined }), null);
    });
    it("senza il browser di Playwright usa quello del sistema", async () => {
      const lancia = async (o) => (o.executablePath ? o.executablePath : errore(manca)());
      assert.equal(await avviaSePresente({ scelto: null, lancia, cerca: () => "/usr/bin/google-chrome" }), "/usr/bin/google-chrome");
    });
    for (const m of ["Timeout 30000ms exceeded", "spawn EACCES", "spawn EPERM", "Target page, context or browser has been closed"]) {
      it(`si propaga: ${m}`, async () => {
        await assert.rejects(avviaSePresente({ scelto: null, lancia: errore(m), cerca: () => undefined }), { message: m });
        await assert.rejects(avviaSePresente({ scelto: "/opt/chrome", lancia: errore(m) }), { message: m });
        const lancia = (o) => errore(o.executablePath ? m : manca)();
        await assert.rejects(avviaSePresente({ scelto: null, lancia, cerca: () => "/usr/bin/google-chrome" }), { message: m });
      });
    }
    it("si propagano un `CHROME_PATH` errato e un permesso negato durante la ricerca", async () => {
      await assert.rejects(avviaSePresente({ scelto: "/non/esiste" }), /Executable doesn't exist|executable doesn't exist|Failed to launch/);
      await assert.rejects(avviaSePresente({ scelto: null, lancia: errore(manca), cerca: () => { throw Object.assign(new Error("EACCES"), { code: "EACCES" }); } }), /EACCES/);
    });
  });

  describe("visibilità nel browser", () => {
    const BARRE = { ...CLASSIFICA, view: "bars" };
    const KPI = { type: "kpi", items: [{ label: "Totale", value: 7 }, { label: "Media", value: 3 }] };
    const attesi = vistaAttesa({ blocks: [BARRE, KPI, CLASSIFICA] }, true, { scelto: 2023 });
    const tabella = vistaAttesa({ blocks: [BARRE, KPI, CLASSIFICA] }, true, { scelto: 2023, vista: "tabella" });
    const APRI = '{ const [a, b] = document.querySelectorAll("[role=tab]"); a.setAttribute("aria-selected", "false"); b.setAttribute("aria-selected", "true"); document.getElementById("pannello").hidden = true; document.getElementById("equivalente").hidden = false; }';
    const TABELLA = (id) => `<div data-ds-table id="${id}"><table><caption>Prime · 2023</caption><thead><tr><th id="testa-${id}">Posizione</th><th>Città</th><th>Quota</th><th>Anno</th></tr></thead><tbody><tr id="riga-${id}"><td id="cella-${id}">1</td><th scope="row">Milano</th><td id="dato-${id}">28,0%</td><td>2023</td></tr></tbody></table></div>`;
    const blocco = (i, corpo) => `<section data-ds-block="${i}"><h2 data-ds-title id="titolo-${i}">Blocco ${i}</h2>${corpo}<p data-ds-year-note hidden></p>${i === 2 ? '<div class="dcl-ds-notes"><p id="nota">Dato provvisorio</p></div>' : ""}<div class="dcl-ds-frame-foot" id="pie-${i}">Fonte: ISTAT</div></section>`;
    // Struttura di una pagina unificata: un grafico con la sua tabella equivalente, gli indicatori, una tabella senza grafico.
    // La regola vera del sito: un difetto reso più evidente nella prova nasconderebbe un varco.
    const SR_ONLY = readFileSync(join(import.meta.dirname, "../src/shell.css"), "utf-8").match(/^\.dcl-sr-only \{[^}]*\}/m)[0];
    const HTML = `<!doctype html><style>${SR_ONLY}</style><body style="margin:0;background:#fff"><header class="dcl-pagehead"><h1 id="nome">Furti</h1><p id="sommario" class="dcl-lead">Reati</p></header><main>
      <p>Fonte: <span data-field="card.source" id="fonte">ISTAT</span> · <span data-field="card.license" id="licenza">CC BY</span> <span aria-hidden="true" style="opacity:0">·</span></p>
      <label>Anno <select data-ds-year id="anno"><option>2023</option><option>2022</option></select></label>
      ${blocco(0, `<div role="tablist"><button role="tab" aria-selected="true" aria-controls="pannello">Grafico</button><button role="tab" aria-selected="false" aria-controls="equivalente">Tabella</button></div><div id="pannello"><div data-ds-chart><figure id="figura" style="margin:0">
      <svg class="plot-a1-ramp" width="200" height="40"><g><rect width="200" height="10" fill="#333"/><text id="legenda" y="30">0–50%</text></g></svg><svg id="decoro" aria-hidden="true" width="9" height="9"><rect width="9" height="9"/><text>·</text></svg>
      <svg id="grafico" class="plot-a1" width="300" height="120"><g aria-label="x-axis tick" stroke="#000"><path d="M0,100H300"/></g><g aria-label="x-axis tick label"><text id="asse" y="115">2023</text></g><g id="segni" aria-label="bar" fill="#3263C3"><rect id="primo" y="10" width="200" height="30"/><rect y="50" width="150" height="30"/></g><g aria-label="tip" style="display:none"><path d="M0,0H9"/></g></svg>
      </figure></div></div>${TABELLA("equivalente").replace("data-ds-table", "data-ds-table hidden")}`)}
      ${blocco(1, '<div id="indicatori"><div class="dcl-ds-kpi" id="kpi"><h3 id="nome-kpi">Totale</h3><div class="dcl-ds-kpi-value" id="valore">7</div></div><div class="dcl-ds-kpi"><h3>Media</h3><div class="dcl-ds-kpi-value">3</div></div></div>')}
      ${blocco(2, `<div id="scorre" style="overflow:auto;width:200px;height:90px">${TABELLA("classifica")}<p style="margin-left:900px;width:80px">In fondo</p></div><details><summary>Metodo</summary><p>Nota chiusa</p></details>`)}<div class="dcl-ds-schema"><table><caption><span class="dcl-sr-only">Solo per chi ascolta</span></caption><tr><th>Colonna</th></tr></table></div></main></body>`;
    let browser;
    let page;
    const assente = "nessun browser installato";
    before(async () => {
      // `null` solo se il browser manca: ogni altro errore fa fallire la suite.
      browser = await avviaSePresente();
      page = await browser?.newPage({ viewport: { width: 1000, height: 1400 } });
    });
    after(() => browser?.close());
    const prova = (nome, guasto, atteso) =>
      it(nome, async (t) => {
        if (!page) return t.skip(assente);
        await page.setContent(HTML);
        if (guasto) await page.evaluate(guasto);
        const problemi = (await problemiVista(page, attesi)).join("; ");
        return atteso ? assert.match(problemi, atteso) : assert.equal(problemi, "");
      });
    const stile = (id, css) => `document.getElementById("${id}").style.cssText += ";${css}"`;

    prova("un grafico visibile passa, con suggerimenti nascosti e legenda", null, null);
    prova("una decorazione nascosta non è un grafico nascosto", stile("decoro", "display:none"), null);
    prova("i valori della legenda servono a leggere il grafico", stile("legenda", "opacity:0"), /blocco 1: testo non visibile.*«0–50%»/);
    for (const [dove, id] of [["grafico", "grafico"], ["antenato", "pannello"], ["gruppo dei segni", "segni"], ["un solo segno", "primo"]]) {
      prova(`opacity: 0 su ${dove}`, stile(id, "opacity:0"), /opacity 0/);
      prova(`display: none su ${dove}`, stile(id, "display:none"), /display: none/);
      prova(`visibility: hidden su ${dove}`, stile(id, "visibility:hidden"), /visibility: hidden/);
    }
    prova("opacità quasi nulla distribuita sugli antenati", `${stile("pannello", "opacity:0.3")};${stile("figura", "opacity:0.3")}`, /opacity 0.09/);
    prova("dimensioni nulle del grafico", stile("grafico", "width:0;height:0"), /dimensioni 0×0/);
    prova("grafico ridotto a zero da un antenato", stile("pannello", "transform:scale(0)"), /dimensioni 0×0/);
    prova("dimensioni nulle dei segni", 'document.querySelectorAll("#segni rect").forEach((r) => r.setAttribute("width", 0) ?? r.setAttribute("height", 0))', /0 segni visibili/);
    prova("segni senza colore", stile("segni", "fill:transparent"), /senza colore/);
    prova("segni del colore dello sfondo", stile("segni", "fill:#fff"), /blocco 1 \(ranking\): 2 segni del grafico non visibili: non si vede nell'immagine/);
    prova("segni tagliati da un antenato", stile("figura", "height:0;overflow:hidden"), /blocco 1 \(ranking\): 2 segni del grafico non visibili: non si vede nell'immagine/);
    prova("segni resi trasparenti da un filtro", stile("figura", "filter:opacity(0)"), /blocco 1 \(ranking\): 2 segni del grafico non visibili: non si vede nell'immagine/);
    prova("segni coperti da un altro elemento", 'document.body.appendChild(document.createElement("div")).style.cssText = "position:absolute;inset:0;background:#fff"', /blocco 1 \(ranking\): 2 segni del grafico non visibili: non si vede nell'immagine/);
    prova("grafico fuori dalla pagina", stile("figura", "position:absolute;left:-9999px"), /blocco 1 \(ranking\): 2 segni del grafico non visibili: non si vede nell'immagine/);
    prova("solo la legenda, o solo gli assi, non bastano", 'document.getElementById("segni").remove()', /0 segni visibili/);
    prova("con la sola tabella equivalente il grafico manca", 'document.getElementById("figura").remove()', /grafico non disegnato/);

    // Il titolo sta nel riquadro del grafico, e la legenda in un altro disegno: non sostituiscono le etichette degli assi.
    const TITOLO = 'document.getElementById("figura").insertAdjacentHTML("afterbegin", "<h4>Prime</h4>")';
    const SENZA_ETICHETTE = /^blocco 1 \(ranking\), etichette del grafico: [^;]*$/;
    prova("grafico senza etichette, con il titolo", `${TITOLO}; document.querySelectorAll("#figura svg text").forEach((e) => e.remove())`, SENZA_ETICHETTE);
    prova("grafico senza etichette degli assi, con titolo e legenda", `${TITOLO}; document.querySelectorAll("#grafico text").forEach((e) => e.remove())`, SENZA_ETICHETTE);
    it("mappa: bastano i valori della legenda, a rampa o a classi, ma non il titolo", async (t) => {
      if (!page) return t.skip(assente);
      const mappa = { type: "map", level: "region", data: [{ year: 2023, code: "01", value: 1 }] };
      const etichette = async (guasto) => {
        await page.setContent(HTML);
        await page.evaluate(`${TITOLO}; document.querySelectorAll("#grafico text").forEach((e) => e.remove()); ${guasto}`);
        return (await problemiVista(page, vistaAttesa({ blocks: [mappa, KPI, CLASSIFICA] }, true, { scelto: 2023 }))).filter((p) => p.includes("etichette del grafico"));
      };
      const togli = 'document.getElementById("legenda").remove()';
      assert.deepEqual(await etichette(""), []);
      assert.deepEqual(await etichette(`${togli}; document.getElementById("figura").insertAdjacentHTML("afterbegin", "<span class=plot-a1-swatch>0–50%</span>")`), []);
      assert.equal((await etichette(togli)).length, 1);
    });

    // Indicatori, tabelle e testi: la stessa logica dei grafici.
    for (const [cosa, id, atteso] of [
      ["gli indicatori", "indicatori", /valore di un indicatore: contenuto obbligatorio non visibile/],
      ["il valore di un indicatore", "valore", /valore di un indicatore: contenuto obbligatorio non visibile/],
      ["il nome di un indicatore", "nome-kpi", /nome di un indicatore: contenuto obbligatorio non visibile/],
      ["una tabella senza grafico", "classifica", /cella della tabella: contenuto obbligatorio non visibile/],
      ["una riga di tabella", "riga-classifica", /cella della tabella: contenuto obbligatorio non visibile/],
      ["una sola cella", "cella-classifica", /blocco 3: testo non visibile.*«1»/],
      ["il titolo della pagina", "nome", /titolo della pagina: contenuto obbligatorio non visibile/],
      ["il sommario", "sommario", /testo non visibile.*«Reati»/],
      ["il titolo di un blocco", "titolo-1", /blocco 2 \(kpi\), titolo: contenuto obbligatorio non visibile/],
      ["la fonte", "fonte", /fonte: contenuto obbligatorio non visibile/],
      ["la licenza", "licenza", /licenza: contenuto obbligatorio non visibile/],
      ["il piè di un blocco", "pie-1", /piè con fonte e licenza: contenuto obbligatorio non visibile/],
      ["il selettore dell'anno", "anno", /selettore dell'anno: contenuto obbligatorio non visibile/],
      ["le etichette dell'asse", "asse", /blocco 1: testo non visibile.*«2023»/],
    ]) {
      for (const css of ["opacity:0", "display:none", "visibility:hidden"]) prova(`${css} su ${cosa}`, stile(id, css), atteso);
    }
    for (const [cosa, id] of [["indicatori", "indicatori"], ["tabella", "classifica"]]) {
      prova(`dimensioni nulle: ${cosa}`, stile(id, "transform:scale(0)"), /dimensioni 0×0/);
      prova(`caratteri a zero: ${cosa}`, `document.querySelectorAll("#${id}, #${id} *").forEach((e) => { e.style.fontSize = "0"; })`, /dimensioni 0×0/);
      prova(`tagliati da un antenato: ${cosa}`, stile(id, "height:0;overflow:hidden"), /tagliato, fuori/);
      prova(`fuori dalla pagina: ${cosa}`, `${stile("scorre", "overflow:visible")};${stile(id, "position:absolute;left:-9999px")}`, /fuori dalla pagina/);
      prova(`testo trasparente: ${cosa}`, stile(id, "color:transparent"), /senza colore/);
      prova(`testo del colore dello sfondo: ${cosa}`, stile(id, "color:#fff"), /non si vede nell'immagine/);
      prova(`resi trasparenti da un filtro: ${cosa}`, stile(id, "filter:opacity(0)"), /non si vede nell'immagine/);
      prova(`nascosti con hidden: ${cosa}`, `document.getElementById("${id}").hidden = true`, /display: none/);
      prova(`marcati come decorativi: ${cosa}`, `document.getElementById("${id}").setAttribute("aria-hidden", "true")`, /contenuto obbligatorio marcato come nascosto/);
    }
    prova("tutto coperto da un altro elemento", 'document.body.appendChild(document.createElement("div")).style.cssText = "position:absolute;inset:0;background:#fff"', /testo non visibile, non si vede nell'immagine/);
    prova("un indicatore in meno", 'document.getElementById("kpi").remove()', /valore di un indicatore: 1 in pagina, 2 attesi/);
    prova("un pannello nascosto senza una scheda che lo apra non è voluto", 'document.querySelector("[role=tablist]").remove()', /display: none \(#equivalente\)/);
    prova("un avviso obbligatorio non diventa voluto con hidden", 'document.getElementById("fonte").hidden = true', /fonte: contenuto obbligatorio non visibile/);
    prova("un riquadro che scorre con il resto raggiungibile passa", 'document.getElementById("scorre").scrollTop = 0', null);

    it("nella vista tabella devono vedersi le tabelle equivalenti, non i grafici", async (t) => {
      if (!page) return t.skip(assente);
      await page.setContent(HTML);
      assert.match((await problemiVista(page, tabella)).join(), /blocco 1 \(ranking\), cella della tabella: contenuto obbligatorio marcato come nascosto/);
      await page.evaluate(APRI);
      assert.deepEqual(await problemiVista(page, tabella), []);
      await page.evaluate('document.getElementById("equivalente").style.opacity = 0');
      assert.match((await problemiVista(page, tabella)).join(), /blocco 1 \(ranking\), cella della tabella: contenuto obbligatorio non visibile/);
    });
    describe("le eccezioni non coprono nessun contenuto obbligatorio", () => {
      // In due metà alternate: accanto a ogni contenuto nascosto ne resta uno che si vede.
      const META = [["nome", "fonte", "titolo-0", "nome-kpi", "testa-classifica", "dato-classifica", "pie-2"], ["sommario", "licenza", "titolo-1", "valore", "cella-classifica", "nota", "pie-0"]];
      const EQUIVALENTE = ["testa-equivalente", "cella-equivalente", "dato-equivalente"];
      const SVG = ["asse", "legenda", "grafico", "segni", "primo"]; // dentro un grafico non si può avvolgere un elemento HTML
      /* global window */
      /** Contenuti guastati insieme che il controllo non segnala uno per uno. */
      const sfuggiti = async (ids, codice, aperta = false) => {
        await page.setContent(HTML);
        if (aperta) await page.evaluate(APRI);
        await page.evaluate(`for (const id of ${JSON.stringify(ids)}) { const e = document.getElementById(id); window[id + "Prima"] = e; ${codice} }`);
        const problemi = await problemiVista(page, aperta ? tabella : attesi);
        if (ids.length === 1) return problemi.length ? [] : ids;
        return page.evaluate((tutti) => tutti.filter((id) => !window.dclVista.problemi.some(({ e }) => window[`${id}Prima`].contains(e))), ids);
      };
      const avvolgi = (html) => `const c = document.createElement("div"); c.innerHTML = ${JSON.stringify(html)}; const q = c.querySelector("[data-qui]"); e.replaceWith(c.firstElementChild); q.append(e);`;
      const MARCHI = {
        "aria-hidden e opacity: 0": 'e.setAttribute("aria-hidden", "true"); e.style.opacity = 0;',
        "aria-hidden di un antenato e display: none": 'e.parentElement.setAttribute("aria-hidden", "true"); e.style.display = "none";',
        "classe per screen reader": 'e.classList.add("dcl-sr-only");',
        "copertura di un altro anno": 'e.dataset.dsCoverageYear = "1999"; e.setAttribute("hidden", ""); e.style.display = "none";',
      };
      // Nessuno di questi usa opacity, display o visibility: li vede solo il confronto dei pixel.
      const RITAGLI = {
        "regola visually-hidden senza classe": `e.style.cssText += ";${SR_ONLY.replace(/\/\*.*?\*\/|\s+/gs, " ").match(/\{(.*)\}/)[1].trim()}";`,
        "un pixel senza clip": 'e.style.cssText += ";display:block;position:absolute;width:1px;height:1px;overflow:hidden";',
        "altezza zero": 'e.style.cssText += ";display:block;height:0;padding:0;border:0;overflow:hidden";',
        "altezza di un pixel": 'e.style.cssText += ";display:block;height:1px;padding:0;border:0;overflow:hidden";',
        "larghezza zero": 'e.style.cssText += ";display:block;width:0;min-width:0;padding:0;border:0;overflow:hidden";',
        "clip-path": 'e.style.clipPath = "inset(100%)";',
        "maschera": 'e.style.cssText += ";-webkit-mask-image:linear-gradient(transparent,transparent);mask-image:linear-gradient(transparent,transparent)";',
        "rientro fuori dal riquadro": 'e.style.cssText += ";display:block;text-indent:-9999px;overflow:hidden";',
        "content-visibility": 'e.style.cssText += ";display:block;content-visibility:hidden";',
        "spostato fuori dalla pagina": 'e.style.cssText += ";display:block;position:absolute;left:-9999px";',
        "filtro": 'e.style.filter = "opacity(0)";',
        "dello stesso colore dello sfondo": 'for (const x of [e, ...e.querySelectorAll("*")]) x.style.color = "#fff";',
        "coperto da un riquadro": 'const b = e.getBoundingClientRect(); document.body.insertAdjacentHTML("beforeend", `<div style="position:absolute;z-index:9;background:#fff;left:${b.left - 2}px;top:${b.top - 2}px;width:${b.width + 4}px;height:${b.height + 4}px"></div>`);',
      };
      const INVOLUCRI = {
        "riquadro details chiuso": avvolgi("<details><summary>Altro</summary><div data-qui></div></details>"),
        "pannello di una scheda non selezionata": avvolgi('<div><div role="tablist"><button role="tab" aria-selected="true">A</button><button role="tab" aria-selected="false" aria-controls="chiuso">B</button></div><div id="chiuso" hidden data-qui></div></div>'),
        "elemento template": avvolgi("<div><template></template><div data-qui hidden></div></div>"),
      };
      for (const [marchio, codice] of [...Object.entries(MARCHI), ...Object.entries(INVOLUCRI)]) {
        it(marchio, async (t) => {
          if (!page) return t.skip(assente);
          const passati = [];
          // La classe per screen reader non nasconde i segni dentro un svg: lì non è un difetto.
          const singoli = ["anno", "figura", ...(marchio in MARCHI ? SVG : [])].filter((id) => marchio !== "classe per screen reader" || !["segni", "primo"].includes(id));
          for (const ids of [...META, ...singoli.map((id) => [id])]) passati.push(...(await sfuggiti(ids, codice)));
          assert.deepEqual(passati, []);
        });
      }
      for (const [modo, codice] of Object.entries(RITAGLI)) {
        it(`${modo}: ogni contenuto, indicatori e celle della tabella equivalente compresi`, async (t) => {
          if (!page) return t.skip(assente);
          const passati = [...(await sfuggiti(META[0], codice)), ...(await sfuggiti(META[1], codice)), ...(await sfuggiti(EQUIVALENTE, codice, true))];
          assert.deepEqual(passati, []);
        });
      }
      it("ogni cella da sola, anche nella tabella equivalente aperta", async (t) => {
        if (!page) return t.skip(assente);
        const passate = [];
        for (const id of ["classifica", "equivalente"]) {
          for (let i = 0; i < 9; i += 1) {
            await page.setContent(HTML);
            await page.evaluate(APRI);
            await page.evaluate(`{ const e = document.querySelectorAll("#${id} :is(caption, th, td)")[${i}]; e.setAttribute("aria-hidden", "true"); e.style.opacity = 0; }`);
            const problemi = (await problemiVista(page, tabella)).join("; ");
            if (!/contenuto obbligatorio non visibile, 1 su/.test(problemi) || !/marcato come nascosto/.test(problemi)) passate.push(`${id} ${i}: ${problemi}`);
          }
        }
        assert.deepEqual(passate, []);
      });
      prova("aria-hidden su un contenuto obbligatorio che si vede", 'document.getElementById("valore").setAttribute("aria-hidden", "true")', /valore di un indicatore: contenuto obbligatorio marcato come nascosto, #valore: «7»/);
      prova("aria-hidden su un testo non obbligatorio non lo esclude", 'document.querySelector("main > p").insertAdjacentHTML("beforeend", "<i aria-hidden=true style=opacity:0>Aggiornato</i>")', /testo non visibile.*«Aggiornato»/);
      prova("la classe per screen reader su un testo non previsto", 'document.querySelector("main > p").insertAdjacentHTML("beforeend", "<i class=dcl-sr-only>Aggiornato</i>")', /testo non visibile.*«Aggiornato»/);
      prova("una cella di una tabella qualsiasi con il solo testo per screen reader", 'document.querySelector("main").insertAdjacentHTML("beforeend", "<table><tr><td>Tipo</td><td><span class=dcl-sr-only>VARCHAR</span></td></tr></table>")', /cella senza testo visibile: «VARCHAR»/);
      prova("la stessa cella può dire che il dato non è indicato", 'document.querySelector("main").insertAdjacentHTML("beforeend", "<table><tr><td>Tipo</td><td><span class=dcl-sr-only>non indicato</span></td></tr></table>")', null);
      prova("l'avviso sull'anno con un testo deve vedersi", 'document.querySelector("[data-ds-year-note]").textContent = "Anno mostrato: 2022"', /contenuto obbligatorio non visibile.*«Anno mostrato: 2022»/);
    });

    describe("classifiche con valori a zero, disegnate da Plot", () => {
      const classifica = (valori) => ({ ...BARRE, data: valori.map((value, i) => ({ year: 2023, label: `Città ${i}`, value })) });
      const disegna = async (block, guasto) => {
        await page.setContent(HTML);
        for (const f of ["d3/dist/d3.min.js", "@observablehq/plot/dist/plot.umd.min.js"]) await page.addScriptTag({ path: join(import.meta.dirname, "../node_modules", f) });
        await page.evaluate(`{ const d = ${JSON.stringify(block.data)}; const m = Math.max(...d.map((r) => r.value));
          document.getElementById("grafico").replaceWith(Plot.plot({ width: 400, height: 200, marginLeft: 80, x: { domain: [0, m * 1.15 || 1] }, y: { label: null }, marks: [Plot.barX(d, { x: "value", y: "label", fill: "#3263C3", sort: { y: "-x" } })] })); }`);
        if (guasto) await page.evaluate(guasto);
        return (await problemiVista(page, vistaAttesa({ blocks: [block, KPI, CLASSIFICA] }, true, { scelto: 2023 }))).join("; ");
      };
      const SVG = 'document.querySelector("#figura > svg:last-child")';
      for (const [nome, valori, guasto, atteso] of [
        ["tutta a zero: bastano gli assi", [0, 0, 0], null, null],
        ["un solo valore, a zero", [0], null, null],
        ["valori misti: conta solo le barre diverse da zero", [40, 0, 20, 0], null, null],
        ["valori misti, una barra in meno: uno zero non la sostituisce", [40, 0, 20, 0], `${SVG}.querySelector("[aria-label=bar] rect").remove()`, /1 segni visibili nel grafico, almeno 2 attesi/],
        ["valori misti, una barra nascosta", [40, 0], `${SVG}.querySelector("[aria-label=bar] rect").style.opacity = 0`, /segni del grafico non visibili/],
        ["tutta a zero, senza grafico", [0, 0], `${SVG}.remove()`, /grafico non disegnato/],
        ["tutta a zero, grafico invisibile", [0, 0], `${SVG}.style.opacity = 0`, /grafico non visibile/],
        ["tutta a zero, un'etichetta invisibile", [0, 0], `${SVG}.querySelector("[aria-label='y-axis tick label'] text").style.opacity = 0`, /testo non visibile.*«Città/],
      ]) {
        it(nome, async (t) => {
          if (!page) return t.skip(assente);
          const problemi = await disegna(classifica(valori), guasto);
          return atteso ? assert.match(problemi, atteso) : assert.equal(problemi, "");
        });
      }
    });

    describe("riquadri che scorrono", () => {
      const scorre = (css) => stile("scorre", css);
      prova("in larghezza e in altezza: ogni cella si prova quando è in vista", scorre("width:120px;height:40px"), null);
      prova("scorre di lato ma taglia in altezza", `${scorre("overflow:auto hidden;width:60px;height:20px")}`, /cella della tabella: contenuto obbligatorio non visibile.*«28,0%»/);
      prova("taglia di lato ma scorre in altezza", `${scorre("overflow:hidden auto;width:60px")}`, /cella della tabella: contenuto obbligatorio non visibile/);
      prova("troppo piccolo per essere usato", scorre("height:6px"), /cella della tabella: contenuto obbligatorio non visibile/);
      prova("una cella invisibile fuori dalla vista", `${scorre("width:60px;height:40px")};${stile("dato-classifica", "clip-path:inset(100%)")}`, /cella della tabella: contenuto obbligatorio non visibile, 1 su 4: «28,0%»/);
    });
    it("una tabella più alta di quanto il browser fotografi bene, con una sola cella invisibile", async (t) => {
      if (!page) return t.skip(assente);
      await page.setContent(HTML);
      await page.evaluate('{ const r = document.getElementById("riga-classifica"); for (let i = 0; i < 600; i += 1) { const q = r.cloneNode(true); q.cells[1].textContent = `Comune ${i}`; r.parentElement.append(q); } }');
      assert.deepEqual(await problemiVista(page, attesi), []);
      await page.evaluate('document.getElementById("riga-classifica").parentElement.rows[555].cells[1].style.cssText = "display:block;height:0;overflow:hidden;padding:0"');
      assert.match((await problemiVista(page, attesi)).join(), /cella della tabella: contenuto obbligatorio non visibile, 1 su 2404: «Comune 554»/);
    });
    // Il limite dichiarato nel README: metà di ogni riga e 4 px di altezza.
    prova("un titolo tagliato oltre metà della riga", stile("titolo-1", "width:max-content;clip-path:inset(0 60% 0 0)"), /titolo: contenuto obbligatorio non visibile/);
    prova("un titolo tagliato per meno di metà della riga resta fuori dal controllo", stile("titolo-1", "width:max-content;clip-path:inset(0 30% 0 0)"), null);
    prova("un segno di pochi pixel sotto i vicini non è un errore", 'document.getElementById("segni").insertAdjacentHTML("afterbegin", "<rect x=20 y=20 width=3 height=3></rect>"); document.getElementById("segni").innerHTML += ""', null);
    prova("segni tutti di pochi pixel: almeno il più grande deve vedersi", 'document.querySelectorAll("#segni rect").forEach((r) => { r.setAttribute("width", 2); r.style.clipPath = "inset(100%)"; })', /blocco 1 \(ranking\): 2 segni del grafico non visibili/);
    prova("un solo segno tagliato, gli altri visibili", 'document.getElementById("primo").style.clipPath = "inset(100%)"', /blocco 1 \(ranking\): 1 segni del grafico non visibili/);
    prova("un valore invisibile sopra un testo che si vede", 'document.getElementById("valore").style.cssText = "position:absolute;clip-path:inset(100%);margin-top:-30px"', /valore di un indicatore: contenuto obbligatorio non visibile, 1 su 2/);
    prova("un testo dentro un contenitore spento non conta per lui", 'document.getElementById("nota").innerHTML = "<span style=color:#fff>Dato provvisorio</span> <b>fonte</b>"', /blocco 3: testo non visibile.*«Dato provvisorio»/);
    prova("un trattino obbligatorio nascosto a chi ascolta", 'const v = document.getElementById("valore"); v.textContent = "—"; v.setAttribute("aria-hidden", "true")', /valore di un indicatore: contenuto obbligatorio marcato come nascosto.*«—»/);
    prova("un segno decorativo accanto a un testo obbligatorio", 'document.getElementById("pie-1").insertAdjacentHTML("beforeend", "<span aria-hidden=true> · </span>ISTAT")', null);

    it("la prova non lascia tracce sulla pagina", async (t) => {
      if (!page) return t.skip(assente);
      await page.setContent(HTML);
      const prima = await page.content();
      await problemiVista(page, attesi);
      assert.equal(await page.content(), prima);
    });
  });
});

describe("blocchi contro la scheda", () => {
  it("le tabelle generate dalla pagina non danno problemi, in IT e in EN", () => {
    for (const locale of ["it", "en"]) {
      for (const b of [SERIE, CLASSIFICA, REGIONI]) assert.deepEqual(problemiBlocco(b, pagina(b, locale), { locale }), [], `${b.type} ${locale}`);
      assert.deepEqual(problemiBlocco(CLASSIFICA, pagina(CLASSIFICA, locale, 2023), { locale, scelto: 2023 }), []);
    }
    assert.deepEqual(problemiBlocco(NUTS3, vistaNuts3), []);
  });
  it("trova un valore sbagliato in ogni tipo di blocco", () => {
    const casi = [[SERIE, 1, /serie diversi/], [CLASSIFICA, 2, /classifica diversa/], [REGIONI, 1, /regionali diversi/]];
    for (const [b, cella, atteso] of casi) assert.match(problemiBlocco(b, con(pagina(b), (v) => { v.tabella.righe[0][cella] = "999.999"; })).join(), atteso);
    assert.match(problemiBlocco(NUTS3, con(vistaNuts3, (v) => { v.tabella.righe[0][3] = "11"; })).join(), /NUTS 3 diversi/);
    assert.match(problemiBlocco(NUTS3, con(vistaNuts3, (v) => { v.tabella.righe[1][3] = "0"; })).join(), /NUTS 3 diversi/);
  });
  it("trova righe mancanti, grafici assenti, titoli senza periodo", () => {
    const togli = (v) => v.tabella.righe.pop();
    assert.match(problemiBlocco(SERIE, con(pagina(SERIE), togli)).join(), /periodi assenti.*2023/);
    assert.match(problemiBlocco(CLASSIFICA, con(pagina(CLASSIFICA), togli)).join(), /1 righe in classifica, 2 attese/);
    assert.match(problemiBlocco(REGIONI, con(pagina(REGIONI), togli)).join(), /regioni assenti/);
    assert.match(problemiBlocco(SERIE, con(pagina(SERIE), (v) => { v.grafici = 0; })).join(), /grafico non disegnato/);
    assert.match(problemiBlocco(SERIE, con(pagina(SERIE), (v) => { v.titolo = "Spesa"; })).join(), /senza il periodo/);
    assert.match(problemiBlocco(NUTS3, con(vistaNuts3, (v) => { v.note.nonDisegnati = ""; })).join(), /1 valori senza area/);
    assert.deepEqual(problemiBlocco(SERIE, undefined), ["blocco assente dalla pagina"]);
  });
  const COMPOSIZIONE = { type: "composition", title: "Quote", title_en: "Shares", x_label: "Anno", x_label_en: "Year", y_label: "Quota sul totale", y_label_en: "Share of total", y_format: "num", normalize: true, data: [{ x: 2023, group: "A", y: 42 }, { x: 2023, group: "B", y: 126 }, { x: 2024, group: "A", y: 1 }, { x: 2024, group: "B", y: null }] };
  const vistaComposizione = {
    titolo: "Quote · 2023–2024", grafici: 1, note: {},
    tabella: { didascalia: "Quote · 2023–2024", teste: ["Anno", "Voce", "Quota sul totale", "Valore"], righe: [["2023", "A", "25,0%", "42"], ["2023", "B", "75,0%", "126"], ["2024", "A", "100,0%", "1"], ["2024", "B", "nessun dato", "nessun dato"]] },
  };
  it("composizione: valori, quote, voci e tabella equivalente", () => {
    const con1 = (f) => problemiBlocco(COMPOSIZIONE, con(vistaComposizione, (v) => f(v.tabella.righe, v))).join();
    assert.equal(con1(() => {}), "");
    assert.match(con1((r) => { r[0][3] = "999999"; }), /valori della composizione diversi/);
    assert.match(con1((r) => { r[0][2] = "26,0%"; }), /valori della composizione diversi/);
    assert.match(con1((r) => { r[0][2] = "25,0"; }), /valori della composizione diversi/);
    assert.match(con1((r) => { r[3][3] = "0"; }), /valori della composizione diversi/);
    assert.match(con1((r) => r.pop()), /voci assenti.*2024 B/);
    assert.match(con1((r) => r.push(r[0])), /ripetuti/);
    assert.match(con1((r) => r.push(["2024", "C", "1,0%", "1"])), /estranei/);
    assert.match(con1((r, v) => { v.tabella = null; }), /assente o vuota/);
    const semplice = { ...COMPOSIZIONE, normalize: false, y_label: "Valore" };
    const vista = con(vistaComposizione, (v) => { v.tabella.teste.splice(2, 1); v.tabella.righe.forEach((x) => x.splice(2, 1)); });
    assert.deepEqual(problemiBlocco(semplice, vista), []);
    assert.match(problemiBlocco(semplice, con(vista, (v) => { v.tabella.righe[0][2] = "999999"; })).join(), /valori della composizione diversi/);
  });
  it("classifica: anno del titolo, posizioni, colonna dell'anno e periodo del confronto", () => {
    const scelto = 2023;
    const prova = (f) => problemiBlocco(CLASSIFICA, con(pagina(CLASSIFICA, "it", scelto), f), { scelto }).join();
    assert.equal(prova(() => {}), "");
    assert.match(prova((v) => { v.titolo = v.tabella.didascalia = "Prime · 2024"; }), /periodo dei dati mostrati \(2023\)/);
    assert.match(prova((v) => { v.tabella.didascalia = "Prime · 2024"; }), /didascalia/);
    assert.match(prova((v) => { v.tabella.righe[0][0] = "2"; }), /posizioni errate/);
    assert.match(prova((v) => { v.tabella.righe[0][3] = "2024"; }), /anno errato/);
    const aumenti = { ...CLASSIFICA, year: null, data: [{ label: "Roma", value: 5, first_year: 2009, last_year: 2024 }] };
    assert.deepEqual(problemiBlocco(aumenti, pagina(aumenti)), []);
    assert.match(problemiBlocco(aumenti, con(pagina(aumenti), (v) => { v.tabella.righe[0][3] = "2010–2024"; })).join(), /periodo del confronto/);
    assert.match(problemiBlocco(aumenti, con(pagina(aumenti), (v) => { v.titolo = v.tabella.didascalia = "Prime · 2024"; })).join(), /anno che la scheda non dichiara/);
  });
  it("le intestazioni dicono che cosa misurano i valori", () => {
    for (const b of [SERIE, CLASSIFICA, REGIONI]) {
      const i = b.type === "ranking" ? 2 : 1;
      assert.match(problemiBlocco(b, con(pagina(b), (v) => { v.tabella.teste[i] = "Altro"; })).join(), /colonna .* attesa/, b.type);
    }
  });
  it("il periodo atteso non viene dal titolo della pagina", () => {
    assert.equal(periodoAtteso(SERIE), "2020–2023");
    assert.equal(periodoAtteso(CLASSIFICA, 2023), "2023");
    assert.equal(periodoAtteso(CLASSIFICA, 1999), "2024");
    assert.equal(periodoAtteso(COMPOSIZIONE), "2023–2024");
  });
  it("un tipo di blocco nuovo non passa in silenzio", () => {
    const visto = { titolo: "Nuovo · 2024", grafici: 1, note: {}, tabella: { didascalia: "x", teste: ["a"], righe: [["1"]] } };
    assert.match(problemiBlocco({ type: "heatmap", data: [{ x: 2024 }] }, visto).join(), /non previsto/);
  });
  it("indicatori: valore dell'anno scelto, variazione, anno di ripiego", () => {
    const b = { type: "kpi", items: [{ label: "Totale", label_en: "Total", format: "num", value: 30, delta: true, series: [{ x: 2020, y: 10 }, { x: 2024, y: 30 }] }] };
    const vista = (scelto, locale = "it") => ({ titolo: titoloBlocco(bloccoLocale(b, locale), scelto, locale), kpi: celleKpi(bloccoLocale(b, locale), scelto).map((c) => [c.label, formatter(locale)(c.value, c.format)]) });
    for (const scelto of [null, 2020, 2024, 2022]) assert.deepEqual(problemiBlocco(b, vista(scelto), { scelto }), [], String(scelto));
    assert.deepEqual(problemiBlocco(b, vista(2024, "en"), { scelto: 2024, locale: "en" }), []);
    assert.match(problemiBlocco(b, vista(2020), { scelto: 2024 }).join(), /indicatori diversi/);
  });
  it("anni del selettore e somma delle province autonome", () => {
    assert.deepEqual(anniAttesi([CLASSIFICA, SERIE]), [2024, 2023]);
    assert.equal(regioniAttese(REGIONI.data).get("Trentino-Alto Adige"), 50);
  });
});

describe("fonte, licenza e parità", () => {
  const card = { source: "ISTAT", source_url: "https://www.istat.it/", license: "CC BY 4.0" };
  const visto = { fonte: ["ISTAT", "ISTAT"], licenza: ["CC BY 4.0 (dichiarata, non verificata)"], piedi: ["Fonte: ISTAT · Licenza: CC BY 4.0"], link: ["https://www.istat.it/"], avviso: "Licenza dichiarata" };
  it("fonte e licenza coincidono con la scheda in tutti i punti", () => {
    assert.deepEqual(problemiFonte(card, visto), []);
    assert.match(problemiFonte(card, { ...visto, fonte: ["ISTAT", "Eurostat"] }).join(), /fonte diversa/);
    assert.match(problemiFonte(card, { ...visto, licenza: [] }).join(), /licenza diversa/);
    assert.match(problemiFonte(card, { ...visto, piedi: ["Fonte: ISTAT"] }).join(), /sotto il blocco 1/);
    assert.match(problemiFonte(card, { ...visto, piedi: [] }).join(), /nessun piè/);
    assert.match(problemiFonte(card, { ...visto, piedi: [visto.piedi[0], ""] }).join(), /sotto il blocco 2/);
    assert.match(problemiFonte(card, { ...visto, link: [] }).join(), /collegamento alla fonte assente/);
    assert.match(problemiFonte(card, { ...visto, avviso: "" }).join(), /avviso sulla licenza/);
    assert.deepEqual(problemiFonte({ ...card, license: "" }, { ...visto, licenza: ["not declared"], piedi: ["ISTAT · not declared"] }, "en"), []);
  });
  it("una fonte non dichiarata nella scheda si segnala", () => {
    assert.match(problemiFonte({ license: "CC0" }, { ...visto, licenza: ["CC0"], piedi: ["CC0"] }).join(), /fonte non dichiarata.*collegamento alla fonte non dichiarato/);
  });
  it("struttura diversa e testi inglesi mancanti", () => {
    const lato = { sezioni: 5, campi: ["card.source"], anni: ["2024"], collegati: ["a"], italiani: [], blocchi: [pagina(SERIE)] };
    assert.deepEqual(problemiParita(lato, structuredClone(lato)), []);
    assert.match(problemiParita(lato, con(lato, (l) => l.blocchi[0].tabella.righe.pop())).join(), /righe e colonne/);
    assert.match(problemiParita(lato, { ...lato, italiani: ["Spesa"] }).join(), /senza versione inglese: Spesa/);
    assert.match(problemiParita(lato, { ...lato, campi: [] }).join(), /metadati/);
  });
});

describe("schede non ancora unificate", () => {
  const card = { name: "Prova", name_en: "Test", source: "ISTAT", source_url: "https://www.istat.it/", license: "", blocks: [{ type: "kpi", items: [{ label: "Totale", label_en: "Total", format: "pct", value: 30, series: [{ x: 2023, y: 10 }, { x: 2024, y: 30 }] }] }] };
  const visto = { nome: "Prova", titoli: [], kpi: [["Totale", "30,0%"]], tabelle: [], grafici: 0, voci: ["Fonte: ISTAT", "Licenza: non dichiarata"], link: ["https://www.istat.it/"] };
  const prova = (cambia) => problemiSchedaSemplice(card, { ...visto, ...cambia }).join();
  it("con soli indicatori: una pagina vuota o con valori errati non passa", () => {
    assert.equal(prova({}), "");
    assert.match(problemiSchedaSemplice(card, { nome: "", titoli: [], kpi: [], tabelle: [], grafici: 0, voci: [], link: [] }).join(), /nome del dataset.*0 indicatori mostrati, 1 attesi.*fonte assente.*licenza assente.*collegamento/);
    assert.match(prova({ kpi: [["Totale", "31,0%"]] }), /indicatori diversi/);
    assert.match(prova({ kpi: [["Totale", "30"]] }), /indicatori diversi/);
    assert.match(prova({ voci: ["Fonte: ISTAT"] }), /licenza/);
    assert.deepEqual(problemiSchedaSemplice(card, { ...visto, nome: "Test", kpi: [["Total", "30.0%"]], voci: ["Source: ISTAT", "Licence: not declared"] }, "en"), []);
  });
  it("classifiche all'anno di apertura e grafici presenti", () => {
    const con2 = { ...card, blocks: [...card.blocks, CLASSIFICA, SERIE] };
    const tabella = { teste: ["#", "Provincia", "Valore"], righe: [["1", "Milano", "50,0%"], ["2", "Napoli", "40,1%"]] };
    const pag = { ...visto, titoli: ["Prime", "Spesa"], tabelle: [tabella], grafici: 1 };
    assert.equal(annoSchedaSemplice(con2.blocks), 2024);
    assert.deepEqual(problemiSchedaSemplice(con2, pag), []);
    assert.match(problemiSchedaSemplice(con2, { ...pag, grafici: 0 }).join(), /0 grafici disegnati/);
    assert.match(problemiSchedaSemplice(con2, { ...pag, titoli: ["Prime"] }).join(), /titoli assenti: Spesa/);
    assert.match(problemiSchedaSemplice(con2, { ...pag, tabelle: [{ ...tabella, righe: [["2", "Milano", "50,0%"], ["1", "Napoli", "40,1%"]] }] }).join(), /posizioni errate/);
  });
});

describe("copertura delle pagine e uscita del comando", () => {
  const SCRIPT = fileURLToPath(new URL("../scripts/verifica/schede.mjs", import.meta.url));
  /** Build finto: le pagine unificate attese e le schede di un dataset non migrato. */
  const sito = (t) => {
    const dist = mkdtempSync(join(tmpdir(), "dcl-schede-"));
    t.after(() => rmSync(dist, { recursive: true, force: true }));
    for (const d of ["catalogo", "en/catalog", "schede", "en/data-cards", "_file/data"]) mkdirSync(join(dist, d), { recursive: true });
    for (const slug of MIGRATED) for (const d of ["catalogo", "en/catalog"]) writeFileSync(join(dist, d, `${slug}.html`), "<h1>x</h1>");
    for (const d of ["schede", "en/data-cards"]) writeFileSync(join(dist, d, "altro.html"), "<h1>x</h1>");
    const cards = Object.fromEntries([...MIGRATED, "altro"].map((s) => [s, { blocks: [] }]));
    writeFileSync(join(dist, "_file/data/cards.0a1b.json"), JSON.stringify(cards));
    return { dist, cards };
  };
  const [slug] = MIGRATED;

  it("le pagine attese vengono dalle rotte, in entrambe le lingue, con sei varianti ciascuna", (t) => {
    const { dist, cards } = sito(t);
    const pagine = inventario({ dist }, cards);
    assert.deepEqual(pagine.map((p) => p.path), MIGRATED.flatMap((s) => [`/catalogo/${s}`, `/en/catalog/${s}`]));
    assert.equal(variantiAttese(pagine).length, pagine.length * 6);
    assert.deepEqual(inventario({ dist, lingua: "en", dataset: `${slug},${slug}` }, cards).map((p) => p.path), [`/en/catalog/${slug}`]);
    assert.deepEqual(inventario({ dist, dataset: "altro" }, cards).map((p) => [p.path, p.unificata]), [["/schede/altro", false], ["/en/data-cards/altro", false]]);
  });
  it("una pagina attesa che manca, in una sola lingua o senza estensione, ferma il controllo", (t) => {
    for (const dir of ["catalogo", "en/catalog"]) {
      const { dist, cards } = sito(t);
      const file = join(dist, dir, `${slug}.html`);
      renameSync(file, file.slice(0, -5)); // il caso della review: il server risponde ancora 200
      assert.throws(() => inventario({ dist }, cards), NonCompletato);
      assert.throws(() => inventario({ dist, dataset: MIGRATED.at(-1) }, cards), NonCompletato, "anche fuori dalla selezione");
      rmSync(file.slice(0, -5));
      assert.throws(() => inventario({ dist }, cards), /pagina attesa assente/);
    }
  });
  it("una pagina non attesa o nessuna pagina attesa ferma il controllo", (t) => {
    const { dist, cards } = sito(t);
    assert.throws(() => inventario({ dist }, cards, [slug]), /non tra le rotte attese/);
    rmSync(join(dist, "catalogo"), { recursive: true });
    rmSync(join(dist, "en/catalog"), { recursive: true });
    assert.throws(() => inventario({ dist }, cards, []), /nessuna pagina unificata attesa/);
  });
  it("una variante non eseguita o un contenuto non letto non è verde", () => {
    const pagine = [{ path: "/catalogo/a", letta: {} }, { path: "/en/catalog/a", letta: {} }];
    const tutte = variantiAttese(pagine);
    assert.doesNotThrow(() => verificaCopertura(pagine, new Set(tutte)));
    for (const v of tutte) assert.throws(() => verificaCopertura(pagine, new Set(tutte.filter((x) => x !== v))), NonCompletato, v);
    assert.throws(() => verificaCopertura([pagine[0], { ...pagine[1], letta: null }], new Set(tutte)), /contenuto non confrontato: \/en\/catalog\/a/);
  });
  it("il comando esce con 2 e toglie il report precedente", (t) => {
    const { dist } = sito(t);
    const out = join(dist, "out");
    mkdirSync(out);
    writeFileSync(join(out, "report.md"), "verde");
    const file = join(dist, "catalogo", `${slug}.html`);
    renameSync(file, file.slice(0, -5));
    const r = spawnSync(process.execPath, [SCRIPT, "--dist", dist, "--out", out], { encoding: "utf-8" });
    assert.equal(r.status, 2, r.stderr);
    assert.match(r.stderr, /controllo non completato: .*pagina attesa assente/);
    assert.throws(() => rmSync(join(out, "report.md")), /ENOENT/);
  });
  it("il server si chiude anche se la chiusura del browser fallisce", async () => {
    const server = createServer();
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    await assert.rejects(chiudi({ close: async () => { throw new Error("browser bloccato"); } }, server), /browser bloccato/);
    assert.equal(server.listening, false);
    const altro = createServer();
    await new Promise((ok) => altro.listen(0, "127.0.0.1", ok));
    await chiudi(undefined, altro);
    assert.equal(altro.listening, false);
  });
});
