/** Osservatori, scheda fonte, Visualizzazioni, KPI reali della home e Lab Ops (I-16, I-17). */
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { JSDOM } from "jsdom";
import { datasetHref } from "../src/import/explorer.js";
import { mapSvg, homeKpis } from "../src/import/home.js";
import { card, licenceTag } from "../src/import/explorer.js";
import { EXTERNAL_TOOLS } from "../src/import/i18n/strings.js";
import { isStale, markStale, mountFilters, mountViews, protocolCounts, radarMatrix, radarSummary, sourceHref } from "../src/import/observatory.js";
import { labOpsLink, renderObservatoriesPage, renderSourcePage } from "../src/import/pages/observatories.js";
import { renderVisualizationsPage } from "../src/import/pages/visualizations.js";
import { sequential } from "../src/import/palette.js";
import { mountChoice, mountRegional, regionalParts, sortRows, spreadLabels, vizFormat } from "../src/import/viz-hub.js";
import { VIZ_TEXT } from "../src/import/viz-text.js";
import { classify, emissionSeries, observatoryData, publishedViews, regionalIndicators, regionName, regionPaths, sourcePageData, viewTypes } from "../scripts/observatory-page-data.mjs";
import { renderShellHeader, routesFor } from "../scripts/shell.mjs";

/** I dati veri esistono solo con uno snapshot installato: nei test di CI mancano. */
const REAL = { skip: !existsSync("src/data/osservatorio.json") && "snapshot non installato" };

const source = (id, status, extra = {}) => ({
  id, name: `Fonte ${id}`, protocol: "html", url: `https://${id}.example.it/`, status, http_code: "200", note: null, red_streak: 0,
  licence: { declared: true, title: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" }, ...extra,
});
const OBS = {
  radar: { status: "ok", probe_date: "2027-01-01" },
  registry: { status: "ok", datasets: 67, marts: 138, updated_at: "2026-12-30" },
  repositories: { status: "ok", public: 57, read_at: "2027-01-02" },
  sources: [
    source("alfa", "GREEN"),
    source("beta", "YELLOW", { protocol: "ckan", note: "risposta lenta <b>${1+1}</b>" }),
    source("gamma", "RED", { protocol: "sdmx", http_code: "503", red_streak: 5 }),
    source("delta", null, { protocol: null, http_code: null, licence: { declared: false, title: null, url: null } }),
  ],
};
const DOWN = { ...OBS, radar: { status: "unavailable" }, sources: OBS.sources.map((s) => ({ ...s, status: null, http_code: null, note: null, red_streak: 0 })) };
const DATASET = { url_slug: "a", name: "A", has_page: true, published: true };
const HUB = {
  regional: [
    { id: "farmaceutica", format: "euro", year: 2025, dataset: DATASET, ...classify([["12", "Lazio", 2.06e9], ["10", "Umbria", 3e8], ["14", "Molise", 1.82e7]].map(([code, name, value]) => ({ code, nuts2: "ITX", name, value }))) },
    { id: "gini", format: "index", year: 2024, dataset: DATASET, ...classify([["12", "Lazio", 0.3], ["10", "Umbria", 0.2], ["14", "Molise", null]].map(([code, name, value]) => ({ code, nuts2: "ITX", name, value }))) },
  ],
  paths: { 12: "M0 0L1 0L1 1Z", 10: "M2 0L3 0L3 1Z", 14: "M4 0L5 0L5 1Z" },
  emissions: { dataset: DATASET, rows: [1990, 2024].map((anno) => ({ anno, trasporti: 1, industrie_energetiche: 2, residenziale_e_servizi: 3, industrie_manifatturiere: 4, totale: 10 })) },
};
const NO_DATA = { radar: { status: "unavailable" }, registry: { status: "unavailable" }, repositories: { status: "unavailable" }, sources: [] };
const html = (md) => md.replace(/^---[\s\S]*?\n---\n/, "").replace(/```js[\s\S]*?```/g, "");
const doc = (md) => new JSDOM(html(md)).window.document;
const NOW = new Date("2027-01-02T12:00:00Z");

describe("dati dell'Osservatorio", () => {
  it("il riepilogo si calcola dalle fonti; senza radar non c'è", () => {
    const r = radarSummary(OBS);
    assert.deepEqual([r.total, r.GREEN, r.YELLOW, r.RED, r.persistent, r.date], [3, 1, 1, 1, 1, "2027-01-01"]);
    assert.equal(radarSummary(DOWN), null);
    assert.equal(radarSummary(undefined), null);
  });
  it("freschezza: oltre tre giorni è non aggiornato, calcolata alla visita", () => {
    assert.equal(isStale("2026-12-30", NOW), false);
    assert.equal(isStale("2026-12-29", NOW), true);
    for (const [locale, text] of [["it", /non aggiornat/], ["en", /out of date|not up to date|stale/i]]) {
      const d = new JSDOM(radarMatrix(OBS, locale)).window.document;
      markStale(d.body, locale, NOW);
      assert.doesNotMatch(d.body.textContent, text);
      markStale(d.body, locale, new Date("2027-01-09T12:00:00Z"));
      assert.match(d.body.textContent, text);
    }
  });
  it("home compatta: stesse celle con nome e stato, fonti in attenzione e in allerta, rimando al dettaglio", () => {
    const d = new JSDOM(radarMatrix(OBS, "it", { compact: true })).window.document;
    const cells = [...d.querySelectorAll(".is-compact a.dcl-obs-cell")];
    assert.deepEqual(cells.map((a) => a.getAttribute("aria-label")), ["alfa: Operativa", "beta: Attenzione", "gamma: Allerta"]);
    assert.ok(cells.every((a) => a.querySelector("svg")));
    assert.equal(d.querySelector(".dcl-obs-foot").textContent, "Fonti in attenzione: betaFonti in allerta: gamma1 allerta persistenteDettaglio delle fonti");
    assert.equal(d.querySelector(".dcl-obs-foot a").getAttribute("href"), "/osservatori");
  });
  it("home: fonti monitorate e fonti con dataset pubblicati sono due conteggi distinti", () => {
    const catalog = { datasets: [{ published: true, source_id: "a" }, { published: true, source_id: "a" }, { published: false, source_id: "b" }] };
    const svg = (locale, n) => mapSvg({ features: [] }, catalog, locale, n);
    assert.match(svg("it", 65), /20 regioni · 65 fonti monitorate.*2 dataset pubblicati da 1 fonti/);
    assert.match(svg("en", 65), /20 regions · 65 monitored sources.*2 datasets published from 1 sources/);
    assert.match(svg("it", 0), />20 regioni</);
  });
  it("«Licenza ?» solo se la licenza del dataset è sconosciuta", () => {
    assert.match(licenceTag(null), /Licenza \?/);
    assert.match(licenceTag("", "en"), /Licence \?/);
    assert.equal(licenceTag("CC BY 4.0"), '<span class="dcl-license-declared">CC BY 4.0 (dichiarata, non verificata)</span>');
    assert.match(licenceTag("CC BY 4.0", "en"), /CC BY 4\.0 \(declared, not verified\)/);
    assert.match(card({ name: "X", url_slug: "x", columns: [] }, 2, "it", { x: { license: "CC BY 4.0" } }), /dichiarata, non verificata/);
    assert.match(card({ name: "X", url_slug: "x", columns: [] }), /title="Licenza non dichiarata: /);
    const published = [{ ...DATASET, licence: "CC BY 4.0" }, { ...DATASET, url_slug: "b", licence: null }];
    const d = doc(renderSourcePage("it", { obs: OBS, source: OBS.sources[0], published, unpublished: 0 }));
    const pending = [...d.querySelectorAll(".dcl-obs-dataset")].map((c) => Boolean(c.querySelector(".dcl-license-pending")));
    assert.deepEqual(pending, [false, true]);
  });
  it("la licenza della scheda fonte arriva da cards.json, per slug", () => {
    const root = mkdtempSync(join(tmpdir(), "dcl-osservatorio-"));
    try {
      mkdirSync(join(root, "src/data"), { recursive: true });
      const write = (name, data) => writeFileSync(join(root, "src/data", name), JSON.stringify(data));
      const dataset = (slug, extra) => ({ ...DATASET, url_slug: slug, name: slug, source_id: "alfa", ...extra });
      write("osservatorio.json", OBS);
      write("catalog.json", { datasets: [dataset("con-licenza"), dataset("senza-licenza"), dataset("senza-scheda"), dataset("altrui", { source_id: "beta" }), dataset("in-arrivo", { published: false })] });
      write("cards.json", { "con-licenza": { license: "CC BY 4.0" }, "senza-licenza": { license: null }, altrui: { license: "CC0" } });
      const data = sourcePageData("alfa", root);
      assert.deepEqual(data.published.map((d) => [d.url_slug, d.licence]), [["con-licenza", "CC BY 4.0"], ["senza-licenza", null], ["senza-scheda", null]]);
      assert.equal(data.unpublished, 1);
      const tags = [...doc(renderSourcePage("it", data)).querySelectorAll(".dcl-obs-dataset")].map((c) => Boolean(c.querySelector(".dcl-license-pending")));
      assert.deepEqual(tags, [false, true, true]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
  it("Visualizzazioni: licenza assente e licenza dichiarata, nelle due lingue", () => {
    const views = { cross: [], datasets: [], catalogDate: "2027-01-02" };
    const page = (locale, licence) => doc(renderVisualizationsPage(locale, {
      obs: OBS, views, ...HUB, regional: HUB.regional.map((r) => ({ ...r, licence })), emissions: { ...HUB.emissions, licence },
    })).body.textContent;
    for (const [locale, label, pending, declared] of [["it", "Licenza", "non dichiarata", "CC BY 4.0 (dichiarata, non verificata)"], ["en", "Licence", "not declared", "CC BY 4.0 (declared, not verified)"]]) {
      const missing = page(locale, null);
      assert.ok(missing.split(`${label}: ${pending}`).length > 4, `${locale}: assente`);
      assert.doesNotMatch(missing, /da verificare|to be verified/i);
      const known = page(locale, "CC BY 4.0");
      assert.ok(known.split(declared).length > 4, `${locale}: dichiarata`);
      // I protocolli descrivono più fonti: nessuna licenza unica da dichiarare.
      assert.equal(known.split(`${label}: ${pending}`).length, 2, `${locale}: solo i protocolli`);
    }
  });
  it("KPI della home: valori dai dati, data propria, non aggiornato e non disponibile", () => {
    const catalog = { total: 4, published: 2, incubating: 2, datasets: [] };
    const k = homeKpis(catalog, { projects: [] }, OBS, "it", NOW);
    assert.deepEqual(k.slice(1, 3).map((x) => x.value), ["67", "3"]);
    assert.match(k[1].population, /138 mart · aggiornato al 2026-12-30/);
    assert.match(k[2].population, /1 verdi · 1 gialle · 1 rosse · rilevazione 2027-01-01/);
    assert.ok(k.some((x) => x.value === "57" && /2027-01-02/.test(x.population)));
    const late = homeKpis(catalog, { projects: [] }, OBS, "en", new Date("2027-01-20T00:00:00Z"));
    assert.equal(late[2].status, "out of date");
    assert.equal(late[2].value, "3");
    for (const o of [NO_DATA, undefined]) {
      const none = homeKpis(catalog, { projects: [] }, o, "it", NOW).filter((x) => x.pending);
      assert.equal(none.length, 3);
      assert.ok(none.every((x) => x.value === undefined));
    }
  });
});

describe("pagina Osservatori", () => {
  for (const locale of ["it", "en"]) {
    it(`${locale}: una riga e una cella per fonte, link alle schede`, () => {
      const md = renderObservatoriesPage(locale, OBS);
      assert.equal(md, renderObservatoriesPage(locale, OBS));
      assert.doesNotMatch(md, /undefined|\[object |NaN/);
      const d = doc(md);
      assert.equal(d.querySelectorAll("h1").length, 1);
      assert.match(d.querySelector("h1").textContent, /\b4\b/);
      assert.deepEqual([...d.querySelectorAll(".dcl-obs-table tbody a")].map((a) => a.getAttribute("href")), OBS.sources.map((s) => sourceHref(s.id, locale)));
      assert.ok(d.querySelectorAll(".dcl-obs-cell").length >= 3);
      assert.ok(d.querySelector(".dcl-table-scroll[tabindex='0'][aria-label]"));
    });
  }
  it("testi esterni: niente HTML e niente codice di Framework", () => {
    const md = html(renderObservatoriesPage("it", OBS));
    assert.ok(!md.includes("${"), "interpolazione di Framework");
    assert.ok(!md.includes("<b>"));
    assert.match(doc(md).body.textContent, /risposta lenta <b>\$\{1\+1\}<\/b>/);
  });
  it("radar non disponibile: lo dichiara, senza conteggi di stato", () => {
    const d = doc(renderObservatoriesPage("it", DOWN));
    assert.equal(d.querySelector(".dcl-stat-grid"), null);
    assert.equal(d.querySelector("[data-dcl-filter='status']"), null);
    assert.match(d.querySelector(".dcl-obs-split").textContent, /non disponibil/i);
    assert.equal(d.querySelectorAll(".dcl-obs-table tbody tr").length, 4);
  });
  it("dati del tutto assenti: pagina valida, nessun conteggio e nessuna scheda", () => {
    for (const locale of ["it", "en"]) {
      const md = renderObservatoriesPage(locale, NO_DATA);
      assert.doesNotMatch(md, /undefined|NaN/);
      assert.doesNotMatch(doc(md).querySelector("h1").textContent, /\d/);
      const d = doc(md);
      assert.ok(d.querySelector(".dcl-obs-pending"));
      assert.equal(d.querySelector("table"), null);
      assert.doesNotMatch(md, /mountFilters/);
      const viz = renderVisualizationsPage(locale, { obs: NO_DATA, views: { cross: [], datasets: [{ dataset: { url_slug: "a", name: "A", has_page: true, published: true }, types: ["map"] }], catalogDate: "2027-01-02" }, ...HUB });
      assert.doesNotMatch(viz, /undefined|NaN/);
      assert.ok(doc(viz).querySelector(".dcl-obs-pending"));
    }
  });
  it("filtri combinati con conteggio e stato vuoto", () => {
    const dom = new JSDOM(html(renderObservatoriesPage("it", OBS)));
    const root = dom.window.document.querySelector("#dcl-obs-list");
    mountFilters(root, (a, b) => `${a}/${b}`);
    const click = (f, v) => root.querySelector(`[data-dcl-filter="${f}"] button[value="${v}"]`).click();
    const shown = () => [...root.querySelectorAll("[data-dcl-item]")].filter((r) => !r.hidden).length;
    assert.equal(shown(), 4);
    click("status", "RED");
    assert.equal(shown(), 1);
    assert.equal(root.querySelector("[data-dcl-count]").textContent, "1/4");
    click("protocol", "ckan");
    assert.equal(shown(), 0);
    assert.equal(root.querySelector("[data-dcl-empty]").hidden, false);
    click("status", "all");
    assert.equal(shown(), 1);
    assert.equal(root.querySelector("[data-dcl-filter='protocol'] [aria-pressed='true']").value, "ckan");
  });
});

describe("scheda fonte", () => {
  it("licenza dichiarata, non dichiarata e allerta persistente", () => {
    const page = (i, locale = "it") => renderSourcePage(locale, { obs: OBS, source: OBS.sources[i], published: [], unpublished: 2 });
    assert.match(page(0), /creativecommons\.org.*dichiarata, non verificata/);
    assert.match(page(3), /Non dichiarata/);
    assert.match(page(3, "en"), /Not declared/);
    assert.match(page(2), /In allerta da 5 rilevazioni consecutive\. risposta HTTP 503/);
    assert.match(page(0), /Nessun dataset pubblicato da questa fonte/);
    assert.match(page(0), /Altri 2 dataset di questa fonte/);
  });
  it("dati reali: ogni fonte ha la sua scheda nelle due lingue, con i soli dataset pubblicati", REAL, () => {
    for (const s of observatoryData().sources) {
      const data = sourcePageData(s.id);
      assert.ok(data.published.every((d) => d.published && d.source_id === s.id));
      for (const locale of ["it", "en"]) {
        const md = renderSourcePage(locale, data);
        assert.doesNotMatch(md, /undefined|\[object |NaN/, `${locale} ${s.id}`);
        assert.ok(!html(md).includes("${"), s.id);
      }
    }
    assert.throws(() => sourcePageData("inesistente"), /assente/);
  });
});

describe("Visualizzazioni", () => {
  it("nomi regionali: varianti delle fonti, Province autonome solo se sommabili", () => {
    for (const [name, want] of [["F. V. Giulia", "Friuli-Venezia Giulia"], ["EMILIA-ROMAGNA", "Emilia-Romagna"], ["Emilia Romagna", "Emilia-Romagna"], ["VALLE D'AOSTA", "Valle d'Aosta"], ["Sud (aggregato ISTAT)", null], ["P. A. Trento", null]]) assert.equal(regionName(name), want);
    assert.equal(regionName("PROVINCIA DI BOLZANO", { mergePA: true }), "Trentino-Alto Adige");
  });
  it("indicatori regionali: stessi valori delle pagine dei dataset", REAL, () => {
    const load = (f) => JSON.parse(readFileSync(`src/data/${f}.json`, "utf-8"));
    const by = Object.fromEntries(regionalIndicators().map((i) => [i.id, i]));
    for (const i of Object.values(by)) {
      assert.equal(i.rows.length, 20);
      assert.equal(i.bins.length, 7);
      assert.equal(i.bins.reduce((a, b) => a + b.count, 0), i.covered);
      for (const [k, b] of i.bins.entries()) assert.equal(i.rows.filter((r) => r.bin === k).length, b.count);
      assert.ok(datasetHref(i.dataset, "it").startsWith("/dataset/"), i.id);
      assert.deepEqual(i.rows.filter((v) => v.value === null).map((v) => v.name), i.id === "gini" ? ["Trentino-Alto Adige"] : [], i.id);
    }
    const total = (i) => i.rows.reduce((a, v) => a + (v.value ?? 0), 0);
    const near = (a, b) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${a} ${b}`);
    near(total(by.lea), load("bdap-lea-regioni").filter((r) => r.anno_riferimento === by.lea.year).reduce((a, r) => a + r.importo_totale, 0));
    near(total(by.farmaceutica), load("aifa-spesa").filter((r) => r.anno === by.farmaceutica.year).reduce((a, r) => a + (r.spesa_convenzionata ?? 0), 0));
    assert.ok(by.differenziata.rows.every((v) => v.value > 0 && v.value < 100));
    assert.ok(by.gini.rows.every((v) => v.value === null || (v.value > 0 && v.value < 1)));
  });
  it("scelta dell'indicatore: un solo pannello visibile e un solo pulsante premuto", () => {
    const dom = new JSDOM('<div id="r"><div data-dcl-choice><button value="a" aria-pressed="true"></button><button value="b" aria-pressed="false"></button></div><p data-dcl-panel="a"></p><p data-dcl-panel="b" hidden></p></div>');
    const root = dom.window.document.querySelector("#r");
    const seen = [];
    const current = mountChoice(root, (id) => seen.push(id));
    assert.equal(current(), "a");
    root.querySelector("button[value='b']").click();
    assert.equal(current(), "b");
    assert.deepEqual(seen, ["b"]);
    assert.deepEqual([...root.querySelectorAll("[data-dcl-panel]")].map((p) => p.hidden), [true, false]);
  });
  it("etichette di fine linea: distanza minima rispettata", () => {
    for (const y of [[20, 100, 103, 160], [100, 120, 121, 131, 40], [50, 50, 50]]) {
      const at = spreadLabels(y).map((d, i) => y[i] + d).sort((a, b) => a - b);
      for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= 13.999, at.join());
    }
    assert.deepEqual(spreadLabels([10, 90, 50]), [0, 0, 0]);
  });
  it("mappa: legenda, tabella e regioni dicono lo stesso; tastiera e ordinamento", () => {
    for (const locale of ["it", "en"]) {
      const T = VIZ_TEXT[locale];
      const dom = new JSDOM(html(renderVisualizationsPage(locale, { obs: OBS, views: { cross: [], datasets: [], catalogDate: "2027-01-02" }, ...HUB })));
      const root = dom.window.document.querySelector("#dcl-viz-regional");
      const indicators = HUB.regional.map((i) => ({ ...i, date: "2027-01-02", repo: "r", link: "d" }));
      mountRegional(root, { T, indicators, locale });
      const $ = (s) => root.querySelector(s);
      const check = (ind) => {
        for (const r of ind.rows) {
          const text = r.value === null ? T.noData : vizFormat(r.value, ind.format, locale);
          assert.ok($(`path[data-code="${r.code}"]`).getAttribute("aria-label").includes(text));
          const cells = [...root.querySelectorAll("tbody tr")].find((tr) => tr.cells[0].textContent === r.code).cells;
          assert.equal(cells[3].textContent, text);
        }
        assert.equal(root.querySelectorAll("[data-class]").length, ind.bins.length + (ind.covered < ind.rows.length ? 1 : 0));
      };
      check(indicators[0]);
      const key = (el, k) => el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: k, bubbles: true }));
      key($('path[data-code="12"]'), "Enter");
      assert.equal($('path[data-code="12"]').getAttribute("aria-pressed"), "true");
      assert.match($(".dcl-viz-inspector").textContent, /Lazio.*ISTAT 12/);
      key($('path[data-code="12"]'), " ");
      assert.equal($('path[data-code="12"]').getAttribute("aria-pressed"), "false");
      $('[data-dcl-choice] button[value="gini"]').click();
      check(indicators[1]);
      assert.ok($('[data-slot="banner"]').textContent.includes(T.partialTitle));
      $('[data-sort="name"]').click();
      assert.deepEqual([...root.querySelectorAll("tbody th")].map((c) => c.textContent), ["Lazio", "Molise", "Umbria"]);
      assert.equal($('th[aria-sort="ascending"]').textContent.trim(), T.colRegion);
      $('.dcl-views button[value="table"]').click();
      assert.equal($('[data-dcl-view="chart"]').hidden, true);
      assert.equal($('[data-dcl-view="table"]').hidden, false);
      assert.equal(regionalParts(T, indicators[0], HUB.paths, locale).banner, "");
    }
    assert.deepEqual(sortRows(HUB.regional[1].rows, "value", "asc").map((r) => r.value), [0.2, 0.3, null]);
  });
  it("formato dei valori del prototipo, nelle due lingue", () => {
    assert.deepEqual([2.06e9, 663919192, 24567.4].map((v) => vizFormat(v, "euro", "it")), ["2,06 mld €", "663,9 mln €", "24.567 €"]);
    assert.deepEqual([2.06e9, 663919192].map((v) => vizFormat(v, "euro", "en")), ["2.06 bn €", "663.9 M €"]);
  });
  it("colori della mappa: la scala dei dati del Lab, in tutti i temi", () => {
    const css = readFileSync("src/tokens.css", "utf-8");
    sequential.light.forEach((c, i) => assert.equal(css.split(`--dcl-seq-${i + 1}: ${c};`).length, 2, c));
    sequential.dark.forEach((c, i) => assert.equal(css.split(`--dcl-seq-${i + 1}: ${c};`).length, 3, c));
  });
  it("contorni: venti regioni chiuse dentro il riquadro", () => {
    const paths = Object.values(regionPaths());
    assert.equal(paths.length, 20);
    for (const d of paths) {
      assert.match(d, /^M.*Z$/);
      for (const [, x, y] of d.matchAll(/[ML]([\d.-]+) ([\d.-]+)/g)) assert.ok(x > 41 && x < 364 && y > 25 && y < 408, `${x} ${y}`);
    }
  });
  it("il tipo si riconosce dal codice o dai blocchi", () => {
    assert.deepEqual(viewTypes("Plot.lineY(x) Plot.barX(y)"), ["series", "comparison"]);
    assert.deepEqual(viewTypes("testo senza grafici"), []);
    assert.deepEqual(viewTypes("", [{ type: "map" }, { type: "kpi" }, { type: "ranking" }]), ["map", "comparison"]);
  });
  it("raccoglie le viste esistenti senza cambiarne gli indirizzi", REAL, () => {
    const views = publishedViews();
    assert.deepEqual(views.cross.map((v) => v.href), readdirSync("src/cross-views").filter((f) => f.endsWith(".md")).sort().map((f) => `/cross-views/${f.slice(0, -3)}`));
    assert.ok(views.datasets.length > 20, String(views.datasets.length));
    for (const locale of ["it", "en"]) {
      const md = renderVisualizationsPage(locale, { obs: OBS, views, regional: regionalIndicators(), paths: regionPaths(), emissions: emissionSeries() });
      assert.doesNotMatch(md, /undefined|\[object |NaN/);
      const d = doc(md);
      assert.deepEqual([...d.querySelectorAll("[data-dcl-item] h3 a")].map((a) => a.getAttribute("href")), views.datasets.map((v) => datasetHref(v.dataset, locale)));
      assert.equal(d.querySelectorAll("#dcl-viz-regional [data-dcl-choice] button").length, 5);
      assert.equal(d.querySelectorAll("#dcl-viz-regional path[data-code]").length, 20);
      for (const f of d.querySelectorAll(".dcl-chartframe")) {
        assert.ok(f.querySelector(".dcl-textalt"));
        assert.match(f.querySelector(".dcl-chartframe-foot").textContent, locale === "it" ? /Fonte: .*Licenza: .*Agg\. 20\d\d-/ : /Source: .*Licence: .*Upd\. 20\d\d-/);
      }
      const dom = new JSDOM(html(md));
      mountViews(dom.window.document.body);
      const f = dom.window.document.querySelector(".dcl-chartframe");
      assert.equal(f.querySelector("[data-dcl-view='table']").hidden, true);
      f.querySelector("button[value='table']").click();
      assert.equal(f.querySelector("[data-dcl-view='chart']").hidden, true);
    }
  });
  it("protocolli: somma uguale al numero di fonti", () => {
    assert.equal(protocolCounts(OBS.sources, "it").reduce((a, p) => a + p.count, 0), 4);
  });
});

describe("Lab Ops: strumento esterno", () => {
  const on = { labOps: { ...EXTERNAL_TOOLS.labOps, enabled: true } };
  it("spento fino alla conferma: stato, nessun indirizzo", () => {
    assert.equal(EXTERNAL_TOOLS.labOps.enabled, false);
    assert.doesNotMatch(renderShellHeader({ path: "/", title: "x" }) + labOpsLink("Lab Ops"), /streamlit/);
  });
  it("acceso: link esterno dichiarato, in una nuova scheda", () => {
    for (const locale of ["it", "en"]) {
      const link = labOpsLink("Lab Ops", locale, on.labOps);
      assert.match(link, /href="https:\/\/[^"]+" target="_blank" rel="noopener noreferrer"/);
      assert.match(link, locale === "it" ? /strumento esterno/ : /external tool/);
      assert.equal(routesFor(locale, on).labOps.href ?? routesFor(locale, on).labOps.external, EXTERNAL_TOOLS.labOps.href);
    }
  });
});
