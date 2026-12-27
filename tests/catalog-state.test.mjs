/**
 * catalog-state.test.mjs — persistenza dello stato del catalogo (DE#368).
 *
 * G0 approvato da Matteo e Gabri (data-explorer#368, 18/12/2026): stato
 * condivisibile nell'URL (`q`, `theme`, `status`, `sort`, `view`), paginazione
 * e scroll in `history.state` sotto `dclCatalog`, sempre `replaceState`
 * (debounce di 150 ms sulla digitazione), nessuna archiviazione locale.
 * `mountCatalog` gira in JSDOM con un URL reale, così `location` e `history`
 * sono quelli del documento.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { renderCatalogPage } from "../src/import/pages/catalog.js";
import {
  CATALOG_HISTORY_KEY,
  CATALOG_PAGE,
  CATALOG_QUERY_MAX,
  CATALOG_URL_DEBOUNCE_MS,
  catalogFilterKey,
  catalogSearch,
  clampCatalogLimit,
  clampCatalogScroll,
  parseCatalogParams,
  readCatalogHistory,
  writeCatalogHistory,
} from "../src/import/explorer.js";

const THEME_IDS = ["all", "ambiente", "sanita", "none"];
const THEMES = [{ slug: "ambiente", name: "Ambiente", name_en: "Environment" }, { slug: "sanita", name: "Sanità", name_en: "Health" }];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const dataset = (i) => ({
  slug: `ds-${String(i).padStart(2, "0")}`,
  url_slug: `ds-${i}`,
  name: `Dataset ${String(i).padStart(2, "0")}`,
  theme: i % 10 === 0 ? "" : i % 2 ? "ambiente" : "sanita",
  theme_name: i % 10 === 0 ? "" : i % 2 ? "Ambiente" : "Sanità",
  published: i % 3 !== 0,
  has_page: i % 3 !== 0,
  page_url: i % 3 === 0 ? null : `/dataset/ds-${i}`,
  period: { start: 2010, end: 2020 + (i % 5) },
  source_id: "src",
  columns: [],
});

function catalogBody(locale) {
  const md = renderCatalogPage(locale);
  return md.slice(md.indexOf('<div id="dcl-main-content"'), md.indexOf("```js"));
}

/**
 * Pagina del catalogo in JSDOM. `url` è l'URL di partenza, `state` il
 * `history.state` già presente (ritorno con Indietro), `before` un hook prima
 * del montaggio (spie, stub).
 */
async function catalogPage({ n = 90, url = "https://explorer.dataciviclab.org/catalogo", state, locale = "it", before, scrollHeight = 20_000 } = {}) {
  const dom = new JSDOM(`<!DOCTYPE html><html lang="${locale}"><body><main id="observablehq-main">${catalogBody(locale)}</main></body></html>`, { url, pretendToBeVisual: true });
  const w = dom.window;
  const doc = w.document;
  if (state !== undefined) w.history.replaceState(state, "", w.location.href);
  Object.defineProperty(doc.documentElement, "scrollHeight", { configurable: true, get: () => scrollHeight });
  const scrolls = [];
  w.scrollTo = (x, y) => { scrolls.push(y); Object.defineProperty(w, "scrollY", { configurable: true, value: y }); w.dispatchEvent(new w.Event("scroll")); };
  // JSDOM non implementa scrollRestoration: si simula il valore dei browser.
  if (!("scrollRestoration" in w.history)) w.history.scrollRestoration = "auto";
  const calls = { replace: 0, push: 0 };
  const replace = w.history.replaceState.bind(w.history);
  w.history.replaceState = (...a) => { calls.replace += 1; return replace(...a); };
  const push = w.history.pushState.bind(w.history);
  w.history.pushState = (...a) => { calls.push += 1; return push(...a); };
  before?.(w);
  const prev = globalThis.document;
  globalThis.document = doc;
  const { mountCatalog } = await import("../src/import/explorer.js");
  const catalog = { updated_at: "2026-12-18", total: n, published: n, datasets: Array.from({ length: n }, (_, i) => dataset(i + 1)) };
  const mount = () => mountCatalog({ catalog, themes: THEMES, ...(locale === "it" ? {} : { locale }) });
  mount();
  await new Promise((r) => w.requestAnimationFrame(() => r()));
  return {
    w, doc, calls, scrolls, mount,
    items: () => doc.querySelectorAll("#dcl-cat-results .dcl-cat-card, #dcl-cat-results tbody tr").length,
    entry: () => readCatalogHistory(w.history.state),
    href: () => `${w.location.pathname}${w.location.search}${w.location.hash}`,
    restore: () => { globalThis.document = prev; w.close(); },
  };
}

describe("DE#368: parametri URL (funzioni pure)", () => {
  it("senza query: tutti i valori predefiniti", () => {
    assert.deepEqual(parseCatalogParams("", { themes: THEME_IDS }), { search: "", theme: "all", state: "all", sort: "recent", view: "grid" });
  });
  it("valori validi letti dalle opzioni reali; ignoti e non validi ignorati senza errori", () => {
    assert.deepEqual(parseCatalogParams("?q=spesa&theme=sanita&status=published&sort=name&view=list", { themes: THEME_IDS }),
      { search: "spesa", theme: "sanita", state: "published", sort: "name", view: "list" });
    assert.deepEqual(parseCatalogParams("?theme=inesistente&status=foo&sort=pop&view=cards&extra=1", { themes: THEME_IDS }),
      { search: "", theme: "all", state: "all", sort: "recent", view: "grid" });
    assert.equal(parseCatalogParams("?theme=none", { themes: ["all", "ambiente"] }).theme, "all", "`none` solo se il pulsante esiste");
    assert.equal(parseCatalogParams("?theme=none", { themes: THEME_IDS }).theme, "none");
    assert.equal(parseCatalogParams("?sort=Name", { themes: THEME_IDS }).sort, "recent", "nessuna normalizzazione di maiuscole");
    assert.doesNotThrow(() => parseCatalogParams("?q=%E0%A4%A&theme", { themes: THEME_IDS }));
  });
  it("q: trim e lunghezza massima documentata", () => {
    assert.equal(parseCatalogParams("?q=%20%20bdap%20%20", {}).search, "bdap");
    const long = "x".repeat(CATALOG_QUERY_MAX + 50);
    assert.equal(parseCatalogParams(`?q=${long}`, {}).search.length, CATALOG_QUERY_MAX);
    assert.equal(CATALOG_QUERY_MAX, 100);
  });
  it("serializzazione: predefiniti omessi, parametri estranei conservati nell'ordine", () => {
    const def = { search: "", theme: "all", state: "all", sort: "recent", view: "grid" };
    assert.equal(catalogSearch(def, ""), "");
    assert.equal(catalogSearch(def, "?utm_source=x&q=old&view=list"), "?utm_source=x");
    assert.equal(catalogSearch({ ...def, search: "  spesa pubblica ", theme: "sanita", state: "published", sort: "span", view: "list" }, "?a=1"),
      "?a=1&q=spesa+pubblica&theme=sanita&status=published&sort=span&view=list");
    assert.equal(catalogSearch({ ...def, search: "   " }, ""), "", "q vuoto dopo il trim: omesso");
    assert.equal(catalogSearch({ ...def, search: "x", state: "published" }, "?status=published&utm=1"), "?utm=1&q=x&status=published", "ordine fisso delle chiavi del catalogo");
  });
  it("combinazione di ricerca e filtri: ordinamento e vista non la cambiano", () => {
    const base = { search: "x", theme: "sanita", state: "all", sort: "recent", view: "grid" };
    assert.equal(catalogFilterKey(base), catalogFilterKey({ ...base, sort: "name", view: "list", search: " x " }));
    assert.notEqual(catalogFilterKey(base), catalogFilterKey({ ...base, theme: "ambiente" }));
    assert.notEqual(catalogFilterKey(base), catalogFilterKey({ ...base, state: "published" }));
    assert.notEqual(catalogFilterKey(base), catalogFilterKey({ ...base, search: "y" }));
  });
  it("limit e scrollY validati e limitati", () => {
    assert.equal(CATALOG_PAGE, 24);
    assert.equal(clampCatalogLimit(48, 90), 48);
    assert.equal(clampCatalogLimit(30, 90), 48, "arrotondato al gruppo successivo");
    assert.equal(clampCatalogLimit(999_999, 90), 96, "non oltre il totale arrotondato");
    assert.equal(clampCatalogLimit(48, 10), 24);
    for (const bad of [undefined, null, "abc", -5, 0, NaN, Infinity, {}]) assert.equal(clampCatalogLimit(bad, 90), 24, String(bad));
    assert.equal(clampCatalogScroll(812.6, 5000), 813);
    assert.equal(clampCatalogScroll(9000, 5000), 5000);
    for (const bad of [undefined, null, "abc", -10, NaN, Infinity]) assert.equal(clampCatalogScroll(bad, 5000), 0, String(bad));
  });
  it("history.state: solo la chiave dedicata, le proprietà altrui restano", () => {
    const next = writeCatalogHistory({ other: { a: 1 }, flag: true }, { key: "k", limit: 48, scrollY: 10 });
    assert.deepEqual(next, { other: { a: 1 }, flag: true, [CATALOG_HISTORY_KEY]: { key: "k", limit: 48, scrollY: 10 } });
    assert.deepEqual(writeCatalogHistory(null, { key: "k", limit: 24, scrollY: 0 }), { [CATALOG_HISTORY_KEY]: { key: "k", limit: 24, scrollY: 0 } });
    assert.deepEqual(Object.keys(writeCatalogHistory("stringa", { key: "k", limit: 24, scrollY: 0 })), [CATALOG_HISTORY_KEY]);
    assert.equal(readCatalogHistory(null), null);
    assert.equal(readCatalogHistory({ [CATALOG_HISTORY_KEY]: "rotto" }), null);
    assert.equal(readCatalogHistory({ [CATALOG_HISTORY_KEY]: { limit: 48 } }), null, "senza chiave della combinazione: ignorata");
  });
});

describe("DE#368: mountCatalog con location e history del documento", () => {
  it("link diretto: stato dall'URL, controlli coerenti, nessun annuncio, URL invariato", async () => {
    const p = await catalogPage({ url: "https://explorer.dataciviclab.org/catalogo?q=dataset&theme=sanita&status=published&sort=name&view=list" });
    try {
      const { doc } = p;
      assert.equal(doc.getElementById("dcl-cat-search").value, "dataset");
      assert.equal(doc.getElementById("dcl-cat-sort").value, "name");
      assert.equal(doc.querySelector('[data-theme-filter="sanita"]').getAttribute("aria-pressed"), "true");
      assert.equal(doc.querySelector('[data-state-filter="published"]').getAttribute("aria-pressed"), "true");
      assert.equal(doc.querySelector('[data-view="list"]').getAttribute("aria-pressed"), "true");
      assert.ok(doc.querySelector("#dcl-cat-results tbody tr"), "vista lista");
      const names = [...doc.querySelectorAll("#dcl-cat-results tbody .dcl-cat-name")].map((e) => e.textContent.trim());
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, "it")), "ordine alfabetico effettivo");
      assert.equal(doc.getElementById("dcl-cat-status").textContent, "");
      assert.equal(p.href(), "/catalogo?q=dataset&theme=sanita&status=published&sort=name&view=list");
      assert.equal(p.calls.push, 0);
    } finally { p.restore(); }
  });
  it("senza query: nessun «?» nell'URL e voce di cronologia creata", async () => {
    const p = await catalogPage();
    try {
      assert.equal(p.href(), "/catalogo");
      assert.equal(p.entry().limit, 24);
      assert.equal(p.entry().scrollY, 0);
      assert.equal(p.items(), 24);
    } finally { p.restore(); }
  });
  it("parametri non validi ripuliti; parametri estranei e hash conservati", async () => {
    const p = await catalogPage({ url: "https://explorer.dataciviclab.org/catalogo?utm_source=nl&theme=xxx&status=foo&sort=bar&view=cards&q=%20%20#risultati" });
    try {
      assert.equal(p.href(), "/catalogo?utm_source=nl#risultati");
      assert.equal(p.doc.querySelector('[data-theme-filter="all"]').getAttribute("aria-pressed"), "true");
      assert.equal(p.items(), 24);
    } finally { p.restore(); }
  });
  it("cambi di filtro: replaceState, mai pushState, cronologia invariata; paginazione e scroll azzerati", async () => {
    const p = await catalogPage();
    try {
      const { w, doc } = p;
      const len = w.history.length;
      doc.getElementById("dcl-cat-more").click();
      assert.equal(p.entry().limit, 48);
      w.scrollTo(0, 1500);
      doc.querySelector('[data-theme-filter="ambiente"]').click();
      assert.equal(p.href(), "/catalogo?theme=ambiente");
      assert.equal(p.entry().limit, 24);
      assert.equal(p.entry().scrollY, 0);
      doc.querySelector('[data-state-filter="incubating"]').click();
      const sort = doc.getElementById("dcl-cat-sort");
      sort.value = "span";
      sort.dispatchEvent(new w.Event("change"));
      doc.querySelector('[data-view="list"]').click();
      assert.equal(p.href(), "/catalogo?theme=ambiente&status=incubating&sort=span&view=list");
      assert.equal(p.calls.push, 0);
      assert.equal(w.history.length, len);
      assert.deepEqual(p.scrolls, [1500], "nessun ripristino dello scroll ai cambi di filtro");
    } finally { p.restore(); }
  });
  it("ordinamento e vista non azzerano la paginazione", async () => {
    const p = await catalogPage();
    try {
      const { w, doc } = p;
      doc.getElementById("dcl-cat-more").click();
      const sort = doc.getElementById("dcl-cat-sort");
      sort.value = "name";
      sort.dispatchEvent(new w.Event("change"));
      doc.querySelector('[data-view="list"]').click();
      assert.equal(p.entry().limit, 48);
      assert.equal(p.items(), 48);
    } finally { p.restore(); }
  });
  it("digitazione: un solo aggiornamento dopo 150 ms dall'ultima battuta", async () => {
    const p = await catalogPage();
    try {
      const { w, doc } = p;
      const input = doc.getElementById("dcl-cat-search");
      const before = p.calls.replace;
      for (const v of ["d", "da", "dat"]) { input.value = v; input.dispatchEvent(new w.Event("input")); }
      assert.equal(p.href(), "/catalogo", "subito dopo la battuta l'URL non cambia");
      assert.equal(p.items() > 0, true, "i risultati invece si aggiornano subito");
      await sleep(CATALOG_URL_DEBOUNCE_MS + 60);
      assert.equal(p.href(), "/catalogo?q=dat");
      assert.equal(p.calls.replace - before, 1);
    } finally { p.restore(); }
  });
  it("clic su un dataset subito dopo la battuta: l'aggiornamento in attesa viene scritto prima", async () => {
    const p = await catalogPage();
    try {
      const { w, doc } = p;
      const input = doc.getElementById("dcl-cat-search");
      input.value = "Dataset 0";
      input.dispatchEvent(new w.Event("input"));
      w.scrollTo(0, 640);
      const link = doc.querySelector("#dcl-cat-results a[href]");
      link.addEventListener("click", (e) => e.preventDefault());
      link.click();
      assert.equal(p.href(), "/catalogo?q=Dataset+0");
      assert.equal(p.entry().scrollY, 640);
      const replaces = p.calls.replace;
      await sleep(CATALOG_URL_DEBOUNCE_MS + 60);
      assert.equal(p.calls.replace, replaces, "il timer annullato non riscrive");
    } finally { p.restore(); }
  });
  it("pagehide scrive l'aggiornamento in attesa", async () => {
    const p = await catalogPage();
    try {
      const { w, doc } = p;
      const input = doc.getElementById("dcl-cat-search");
      input.value = "ds";
      input.dispatchEvent(new w.Event("input"));
      w.dispatchEvent(new w.Event("pagehide"));
      assert.equal(p.href(), "/catalogo?q=ds");
    } finally { p.restore(); }
  });
  it("«Mostra altri»: limit in history.state, non nell'URL; A13 invariato", async () => {
    const p = await catalogPage();
    try {
      const { doc } = p;
      doc.getElementById("dcl-cat-more").click();
      assert.equal(p.href(), "/catalogo");
      assert.equal(p.entry().limit, 48);
      assert.equal(doc.getElementById("dcl-cat-status").textContent, "Mostrati 48 di 90 dataset");
      assert.equal(doc.activeElement, doc.querySelectorAll(".dcl-cat-card")[24].querySelector(".dcl-card-title"));
    } finally { p.restore(); }
  });
  it("ritorno (Indietro/ricarica): stessa paginazione, scroll ripristinato dopo il primo render", async () => {
    const url = "https://explorer.dataciviclab.org/catalogo?theme=ambiente&view=list";
    const key = catalogFilterKey({ search: "", theme: "ambiente", state: "all" });
    const p = await catalogPage({ url, state: { [CATALOG_HISTORY_KEY]: { key, limit: 48, scrollY: 1234 } } });
    try {
      assert.equal(p.items(), 45, "48 richieste, 45 voci nel tema ambiente");
      assert.deepEqual(p.scrolls, [1234]);
      assert.equal(p.w.history.scrollRestoration, "manual");
      assert.equal(p.entry().scrollY, 1234, "lo scroll salvato non viene sovrascritto prima del ripristino");
      assert.equal(p.doc.getElementById("dcl-cat-status").textContent, "", "nessun annuncio al ripristino");
    } finally { p.restore(); }
  });
  it("ritorno con una combinazione diversa (URL modificato a mano): paginazione e scroll ignorati", async () => {
    const key = catalogFilterKey({ search: "", theme: "sanita", state: "all" });
    const p = await catalogPage({ url: "https://explorer.dataciviclab.org/catalogo?theme=ambiente", state: { [CATALOG_HISTORY_KEY]: { key, limit: 48, scrollY: 900 } } });
    try {
      assert.equal(p.items(), 24);
      assert.deepEqual(p.scrolls, []);
      assert.equal(p.entry().limit, 24);
    } finally { p.restore(); }
  });
  it("valori salvati fuori intervallo: limitati senza errori", async () => {
    const key = catalogFilterKey({ search: "", theme: "all", state: "all" });
    const p = await catalogPage({ state: { [CATALOG_HISTORY_KEY]: { key, limit: 1e9, scrollY: 1e12 } }, scrollHeight: 5000 });
    try {
      assert.equal(p.items(), 90);
      assert.equal(p.entry().limit, 96);
      assert.ok(p.scrolls[0] <= 5000 && p.scrolls[0] >= 0, `scroll entro la pagina: ${p.scrolls[0]}`);
    } finally { p.restore(); }
    const q = await catalogPage({ state: { [CATALOG_HISTORY_KEY]: { key, limit: "abc", scrollY: -50 } } });
    try {
      assert.equal(q.items(), 24);
      assert.deepEqual(q.scrolls, []);
    } finally { q.restore(); }
  });
  it("proprietà di history.state di altre funzionalità conservate", async () => {
    const p = await catalogPage({ state: { altro: { x: 1 }, n: 3 } });
    try {
      p.doc.querySelector('[data-theme-filter="sanita"]').click();
      p.doc.getElementById("dcl-cat-more").click();
      assert.deepEqual(p.w.history.state.altro, { x: 1 });
      assert.equal(p.w.history.state.n, 3);
      assert.equal(p.entry().limit, 48);
    } finally { p.restore(); }
  });
  it("select ripristinata dal browser: i controlli seguono lo stato", async () => {
    const p = await catalogPage({ before: (w) => { w.document.getElementById("dcl-cat-sort").value = "name"; w.document.getElementById("dcl-cat-search").value = "vecchio"; } });
    try {
      assert.equal(p.doc.getElementById("dcl-cat-sort").value, "recent");
      assert.equal(p.doc.getElementById("dcl-cat-search").value, "");
      assert.equal(p.items(), 24);
    } finally { p.restore(); }
  });
  it("secondo montaggio sulla stessa pagina (bfcache, rivalutazione): nessun effetto", async () => {
    const p = await catalogPage();
    try {
      const html = p.doc.getElementById("dcl-catalog").innerHTML;
      p.mount();
      assert.equal(p.doc.getElementById("dcl-catalog").innerHTML, html);
      const before = p.calls.replace;
      p.doc.querySelector('[data-theme-filter="sanita"]').click();
      assert.equal(p.calls.replace - before, 1, "un solo gestore per clic");
    } finally { p.restore(); }
  });
  it("pageshow da bfcache: nessun nuovo montaggio, solo lo scroll salvato; pageshow normale ignorato", async () => {
    const p = await catalogPage();
    try {
      const { w } = p;
      w.scrollTo(0, 700);
      await sleep(CATALOG_URL_DEBOUNCE_MS + 60);
      assert.equal(p.entry().scrollY, 700);
      const html = p.doc.getElementById("dcl-catalog").innerHTML;
      p.scrolls.length = 0;
      const show = (persisted) => { const e = new w.Event("pageshow"); Object.defineProperty(e, "persisted", { value: persisted }); w.dispatchEvent(e); };
      show(false);
      assert.deepEqual(p.scrolls, []);
      show(true);
      assert.deepEqual(p.scrolls, [700]);
      assert.equal(p.doc.getElementById("dcl-catalog").innerHTML, html);
    } finally { p.restore(); }
  });
  it("replaceState che lancia (Safari): nessun errore, il catalogo funziona", async () => {
    const p = await catalogPage({ before: (w) => { w.history.replaceState = () => { throw new w.DOMException("too many calls", "SecurityError"); }; } });
    try {
      assert.doesNotThrow(() => p.doc.querySelector('[data-theme-filter="sanita"]').click());
      assert.equal(p.doc.querySelector('[data-theme-filter="sanita"]').getAttribute("aria-pressed"), "true");
      assert.doesNotThrow(() => p.doc.getElementById("dcl-cat-more").click());
    } finally { p.restore(); }
  });
  it("nessun sessionStorage, localStorage o cookie", async () => {
    const touched = [];
    const p = await catalogPage({
      before: (w) => {
        for (const m of ["getItem", "setItem", "removeItem", "clear", "key"]) {
          const orig = w.Storage.prototype[m];
          w.Storage.prototype[m] = function (...a) { touched.push(m); return orig.apply(this, a); };
        }
        Object.defineProperty(w.document, "cookie", { configurable: true, get: () => { touched.push("cookie:get"); return ""; }, set: () => { touched.push("cookie:set"); } });
      },
    });
    try {
      const { w, doc } = p;
      doc.querySelector('[data-theme-filter="sanita"]').click();
      doc.getElementById("dcl-cat-more").click();
      const input = doc.getElementById("dcl-cat-search");
      input.value = "x";
      input.dispatchEvent(new w.Event("input"));
      await sleep(CATALOG_URL_DEBOUNCE_MS + 60);
      w.dispatchEvent(new w.Event("pagehide"));
      assert.deepEqual(touched, []);
    } finally { p.restore(); }
  });
  it("EN: stessi parametri e stessi valori neutri, URL non tradotto", async () => {
    const p = await catalogPage({ locale: "en", url: "https://explorer.dataciviclab.org/en/catalog?theme=sanita&status=published&sort=name" });
    try {
      const { doc } = p;
      assert.equal(doc.querySelector('[data-theme-filter="sanita"]').getAttribute("aria-pressed"), "true");
      assert.equal(doc.querySelector('[data-state-filter="published"]').getAttribute("aria-pressed"), "true");
      assert.equal(doc.getElementById("dcl-cat-sort").value, "name");
      doc.querySelector('[data-view="list"]').click();
      assert.equal(p.href(), "/en/catalog?theme=sanita&status=published&sort=name&view=list");
    } finally { p.restore(); }
  });
});
