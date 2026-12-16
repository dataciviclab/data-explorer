/**
 * U-05 lotto 3, blocco 1: /en/explore e /en/catalog (D-G).
 * Componenti dinamici di explorer.js in inglese, fallback italiano marcato,
 * formati en-GB, A13 in inglese, rotte e shell.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";

import { EXPLORER_TEXT, card, filterCatalog, localField, pageState } from "../src/import/explorer.js";
import { renderCatalogPage } from "../src/import/pages/catalog.js";
import { renderExplorePage } from "../src/import/pages/explore.js";
import { counterpartHref, publishedEnglishPaths, resolveRoute } from "../src/import/i18n/routes.js";
import { breadcrumbItems, languageSwitcher, renderShellHeader, routesFor } from "../scripts/shell.mjs";

const leaves = (o, prefix = "") => Object.entries(o).flatMap(([k, v]) =>
  v && typeof v === "object" ? leaves(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]);

describe("testi di explorer.js", () => {
  it("italiano e inglese hanno le stesse chiavi, gli stessi tipi e gli stessi segnaposto", () => {
    const it = Object.fromEntries(leaves(EXPLORER_TEXT.it));
    const en = Object.fromEntries(leaves(EXPLORER_TEXT.en));
    assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort());
    for (const [key, value] of Object.entries(it)) {
      assert.equal(typeof en[key], typeof value, key);
      if (typeof value === "function") {
        assert.equal(en[key].length, value.length, key);
        const args = ["111", "222"].slice(0, value.length);
        if (key !== "countLabel") for (const a of args) assert.equal(en[key](...args).includes(a), true, `${key}: ${a}`);
      } else if (key !== "thDataset") {
        assert.notEqual(en[key], value, `${key} non tradotto`);
      }
    }
  });
});

const ds = (over = {}) => ({
  slug: "ds_x", url_slug: "ds-x", name: "Spesa farmaceutica", description: "Spesa per regione", theme: "sanita",
  theme_name: "Sanità", published: true, page_url: "/dataset/ds-x", period: { start: 2015, end: 2024 }, source_id: "aifa", columns: [1, 2], ...over,
});

describe("campi editoriali e fallback italiano (L3-F02)", () => {
  it("in italiano il campo resta quello pubblicato, senza lang", () => {
    assert.deepEqual(localField(ds({ name_en: "Pharma" }), "name", "it"), { value: "Spesa farmaceutica", lang: "" });
  });
  it("in inglese `*_en` se esiste, altrimenti italiano con lang=\"it\"", () => {
    assert.deepEqual(localField(ds({ name_en: "Pharma" }), "name", "en"), { value: "Pharma", lang: "" });
    assert.deepEqual(localField(ds(), "name", "en"), { value: "Spesa farmaceutica", lang: "it" });
  });
  it("scheda inglese: lang=\"it\" solo sul contenuto italiano, controlli in inglese", () => {
    const html = card(ds(), 2, "en");
    assert.match(html, /<a href="\/dataset\/ds-x" hreflang="it"><span lang="it">Spesa farmaceutica<\/span><\/a>/);
    assert.match(html, /<span class="dcl-accent-text" lang="it">Sanità<\/span>/);
    assert.match(html, /<p class="dcl-card-desc is-plain" lang="it">Spesa per regione<\/p>/);
    assert.match(html, /AIFA · Published/);
    assert.match(html, /aria-label="Licence to be verified"/);
    assert.doesNotMatch(html, /<(article|div|h2)[^>]*lang="it"/, "nessun lang sui contenitori con testo inglese");
  });
  it("scheda inglese con traduzioni: nessun lang, testi inglesi", () => {
    const html = card(ds({ name_en: "Pharmaceutical spending", description_en: "Spending by region", theme_name_en: "Health" }), 2, "en");
    assert.doesNotMatch(html, /\slang="it"/);
    assert.match(html, /<span class="dcl-accent-text">Health<\/span>/);
    assert.match(html, /<a href="\/dataset\/ds-x" hreflang="it">Pharmaceutical spending<\/a>/);
  });
  it("in italiano la scheda è quella pubblicata (nessun hreflang, nessun lang)", () => {
    const html = card(ds({ name_en: "Pharma" }), 2);
    assert.match(html, /<a href="\/dataset\/ds-x">Spesa farmaceutica<\/a>/);
    assert.doesNotMatch(html, /lang=|hreflang=|Pharma"/);
  });
  it("stato della pagina e senza scheda tradotti", () => {
    assert.equal(pageState(ds({ page_url: null, has_card: false }), "en").label, "No sheet");
    assert.equal(pageState(ds({ page_url: null, has_card: false })).label, "Senza scheda");
  });
});

describe("ricerca e ordinamento in inglese", () => {
  const list = [ds({ slug: "a", name: "Zeta", name_en: "Alpha" }), ds({ slug: "b", name: "Beta" })];
  it("la ricerca inglese trova anche i campi `*_en`; quella italiana no", () => {
    assert.equal(filterCatalog(list, { search: "alpha", locale: "en" }).length, 1);
    assert.equal(filterCatalog(list, { search: "alpha" }).length, 0);
  });
  it("l'ordine alfabetico segue il nome mostrato", () => {
    assert.deepEqual(filterCatalog(list, { sort: "name", locale: "en" }).map((d) => d.slug), ["a", "b"]);
    assert.deepEqual(filterCatalog(list, { sort: "name" }).map((d) => d.slug), ["b", "a"]);
  });
});

describe("catalogo inglese (JSDOM): contatori en-GB, A13 e stati", () => {
  const html = () => {
    const md = renderCatalogPage("en");
    return md.slice(md.indexOf('<div id="dcl-main-content"'), md.indexOf("```js"));
  };
  async function page(n = 1300) {
    const dom = new JSDOM(`<!DOCTYPE html><html lang="en"><body><main>${html()}</main></body></html>`, { pretendToBeVisual: true });
    const prev = globalThis.document;
    globalThis.document = dom.window.document;
    const { mountCatalog } = await import("../src/import/explorer.js");
    const datasets = Array.from({ length: n }, (_, i) => ds({ slug: `d${i}`, url_slug: `d-${i}`, name: `Dataset ${i}`, theme: i % 2 ? "sanita" : "" }));
    mountCatalog({ catalog: { updated_at: "2026-12-01", total: n, published: n, datasets }, themes: [{ slug: "sanita", name: "Sanità", name_en: "Health" }], locale: "en" });
    return { doc: dom.window.document, restore: () => { globalThis.document = prev; } };
  }

  it("contatori, filtri e pulsanti in inglese, numeri en-GB", async () => {
    const { doc, restore } = await page();
    try {
      assert.equal(doc.getElementById("dcl-cat-total").textContent, "1,300");
      assert.equal(doc.getElementById("dcl-cat-count").textContent, "1,300");
      assert.equal(doc.getElementById("dcl-cat-shown").textContent, " · showing 24");
      const themes = [...doc.querySelectorAll("[data-theme-filter]")].map((b) => b.textContent);
      assert.deepEqual(themes, ["All themes (1,300)", "Health (650)", "No theme (650)"]);
      const states = [...doc.querySelectorAll("[data-state-filter]")].map((b) => b.textContent);
      assert.deepEqual(states, ["All statuses", "Published in Data Explorer", "Incubating"]);
      assert.equal(doc.getElementById("dcl-cat-more").textContent, "Show 24 more");
      assert.match(doc.querySelector(".dcl-source-note").textContent, /shown in their original Italian unless an English translation is available/);
      assert.equal(doc.querySelector(".dcl-cat-count").textContent, "1,300 datasets in the catalogue · showing 24");
    } finally { restore(); }
  });

  it("A13 in inglese: focus sulla prima voce nuova e annuncio del totale", async () => {
    const { doc, restore } = await page(60);
    try {
      const more = doc.getElementById("dcl-cat-more");
      more.click();
      const cards = doc.querySelectorAll(".dcl-cat-card");
      assert.equal(doc.activeElement, cards[24].querySelector(".dcl-card-title"));
      assert.equal(doc.getElementById("dcl-cat-status").textContent, "Showing 48 of 60 datasets");
    } finally { restore(); }
  });

  it("vista lista e stato vuoto in inglese", async () => {
    const { doc, restore } = await page(30);
    try {
      doc.querySelector('[data-view="list"]').click();
      assert.deepEqual([...doc.querySelectorAll("thead th")].map((th) => th.textContent), ["Dataset", "Source", "Period", "Columns", "Licence"]);
      const input = doc.getElementById("dcl-cat-search");
      input.value = "nessun-risultato-possibile";
      input.dispatchEvent(new doc.defaultView.Event("input"));
      assert.equal(doc.querySelector(".dcl-state-title").textContent, "No results");
      assert.equal(doc.querySelector(".dcl-state [data-dcl-reset]").textContent, "Reset filters");
    } finally { restore(); }
  });

  it("nessun testo italiano dell'interfaccia di explorer.js nel catalogo inglese", async () => {
    const { doc, restore } = await page(60);
    try {
      doc.getElementById("dcl-cat-more").click();
      const text = doc.body.innerHTML;
      const italian = leaves(EXPLORER_TEXT.it).filter(([, v]) => typeof v === "string" && v.length > 3 && v !== EXPLORER_TEXT.en.thDataset);
      assert.deepEqual(italian.filter(([, v]) => text.includes(v)).map(([k]) => k), []);
    } finally { restore(); }
  });
});

describe("singolare inglese con un solo dataset (B1-F01)", () => {
  const T = EXPLORER_TEXT.en;
  it("contatori e annuncio A13 al singolare con 1, al plurale altrimenti", () => {
    assert.equal(T.announce("1", "1"), "Showing 1 of 1 dataset");
    assert.equal(T.announce("1", "2"), "Showing 1 of 2 datasets");
    assert.equal(T.hubThemesCount("1", "1"), "1 of 1 dataset published in catalog.json");
    assert.equal(T.hubThemesCount("0", "1,300"), "0 of 1,300 datasets published in catalog.json");
    assert.equal(T.topicTitle("0", "1"), "0 of 1 dataset published");
    assert.equal(T.countLabel("1"), " dataset in the catalogue");
    assert.equal(T.countLabel("0"), " datasets in the catalogue");
  });
  it("in italiano i testi restano quelli pubblicati", () => {
    assert.equal(EXPLORER_TEXT.it.announce("1", "1"), "Mostrati 1 di 1 dataset");
    assert.equal(EXPLORER_TEXT.it.countLabel("1"), " dataset nel catalogo");
  });
});

describe("ordinamento alfabetico en-GB (B1-F03)", () => {
  it("in inglese la collazione è en-GB, in italiano «it» come pubblicato", () => {
    const list = ["éclair", "Zebra", "apple", "Église"].map((name, i) => ds({ slug: `s${i}`, name, name_en: name }));
    const expected = ["éclair", "Zebra", "apple", "Église"].slice().sort((a, b) => a.localeCompare(b, "en-GB"));
    assert.deepEqual(filterCatalog(list, { sort: "name", locale: "en" }).map((d) => d.name_en), expected);
    const it = ["éclair", "Zebra", "apple", "Église"].slice().sort((a, b) => a.localeCompare(b, "it"));
    assert.deepEqual(filterCatalog(list, { sort: "name" }).map((d) => d.name), it);
  });
});

describe("rotte e shell del blocco 1", () => {
  it("Esplora e Catalogo pubblicati; Progetti, Schede e documentazione no", () => {
    assert.ok(publishedEnglishPaths().includes("/en/explore"));
    assert.ok(publishedEnglishPaths().includes("/en/catalog"));
    for (const id of ["projects", "project-detail", "data-cards", "data-card", "documentation"]) {
      assert.equal(resolveRoute(id === "projects" ? "/progetti/" : id === "data-cards" ? "/schede/" : id === "data-card" ? "/schede/x" : id === "documentation" ? "/metodo/documentazione/" : "/progetti/x").route.translated, false, id);
    }
  });
  it("selettore nei due sensi", () => {
    assert.equal(counterpartHref("/esplora", "en"), "/en/explore");
    assert.equal(counterpartHref("/en/catalog", "it"), "/catalogo");
    assert.match(languageSwitcher("/en/explore"), /href="\/esplora" hreflang="it"/);
  });
  it("navigazione: Explore attiva anche sul catalogo inglese", () => {
    // Dal blocco 2.1 anche le pagine tematiche inglesi.
    assert.deepEqual(routesFor("en").explorer.match, ["/en/explore", "/en/catalog", "/en/themes"]);
    assert.match(renderShellHeader({ path: "/en/catalog", title: "Dataset catalogue" }), /<a class="dcl-nav-link" href="\/en\/explore" aria-current="(page|true)">Explore<\/a>/);
  });
  it("percorso: Home › Explore › Dataset catalogue", () => {
    assert.deepEqual(breadcrumbItems("/en/catalog", "Dataset catalogue"), [["Home", "/en/"], ["Explore", "/en/explore"], ["Dataset catalogue", null]]);
    assert.deepEqual(breadcrumbItems("/en/explore", "Explore"), [["Home", "/en/"], ["Explore", null]]);
    assert.deepEqual(breadcrumbItems("/catalogo", "Catalogo dataset"), [["Home", "/"], ["Esplora", "/esplora"], ["Catalogo dataset", null]], "italiano invariato");
  });
  it("le pagine inglesi montano i componenti in inglese; il catalogo è collegato senza « · IT»", () => {
    assert.match(renderExplorePage("en"), /mountHub\(\{catalog, themes, locale: "en"\}\);/);
    assert.match(renderCatalogPage("en"), /mountCatalog\(\{catalog, themes, locale: "en"\}\);/);
    assert.match(renderExplorePage("en"), /<a class="dcl-link" href="\/en\/catalog"><span>Browse the catalogue<\/span>/);
  });
});
