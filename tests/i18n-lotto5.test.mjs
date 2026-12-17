/**
 * U-05 lotto 5 (D-G): ricerca per lingua e preparazione di U-06.
 * D-L5-1…6 e precisazioni del §10 di U05_LOTTO5_PIANO.md.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSearchIndex, corePages, CORE_PAGES, searchIndex } from "../scripts/search-index.mjs";
import { shellScript } from "../scripts/shell.mjs";
import { alternates, routeById } from "../src/import/i18n/routes.js";

const catalog = {
  datasets: [
    { slug: "a", url_slug: "anac-bandi-gara", name: "Bandi di gara ANAC", name_en: "ANAC tenders", description: "Bandi pubblici", published: true, page_url: "/dataset/anac-bandi-gara", has_card: true, source_id: "anac", period: { start: 2020, end: 2024 } },
    { slug: "b", url_slug: "farmacie", name: "Farmacie", description: "Elenco dell'istruzione sanitaria", published: true, page_url: "/dataset/farmacie", has_card: false, source_id: "minsal" },
    { slug: "c", url_slug: "eurostat-crime-nuts3", name: "Furti in Europa", name_en: "Reported thefts in Europe", published: true, page_url: "/schede/eurostat-crime-nuts3", has_card: true, source_id: "eurostat" },
    { slug: "d", url_slug: "bozza", name: "Bozza", published: false, page_url: "/dataset/bozza" },
  ],
};
const projects = { projects: [
  { slug: "rifiuti-urbani", name: "Rifiuti urbani", name_en: "Municipal waste", description: "Produzione di rifiuti", domain: "ambiente", sources: ["ispra"] },
  { slug: "open-siope", name: "open-siope", description: "Spesa pubblica" },
  { slug: "costituzione-italiana", name: "Costituzione italiana", description: "Testo della Costituzione" },
] };
const pages = [
  { name: "Temi", pages: [{ name: "Sanità", path: "/temi/sanita" }] },
  { name: "Visioni incrociate", pages: [{ name: "Entrate vs Spese", path: "/cross-views/entrate-vs-spese" }] },
  { name: "Metodo", pages: [{ name: "Glossario", path: "/metodo/documentazione/glossario" }, { name: "Agenti AI nel Lab", path: "/metodo/documentazione/agenti-ai" }] },
];
const themes = [{ slug: "sanita", name: "Sanità", name_en: "Health" }];
const manifest = { pages_en: [{ slug: "glossario", title: "Glossary", path: "/en/methodology/documentation/glossario" }, { slug: "agenti-ai", title: "AI agents in the Lab", path: "/en/methodology/documentation/agenti-ai" }] };
const en = () => buildSearchIndex({ catalog, projects, pages, locale: "en", manifest, themes });
const byHref = (items, href) => items.find((x) => x[3] === href);

describe("lotto 5: indice italiano invariato", () => {
  it("stesso formato a cinque campi e stesse pagine principali", () => {
    const it = buildSearchIndex({ catalog, projects, pages });
    assert.ok(it.every((x) => x.length === 5));
    assert.equal(corePages("it"), CORE_PAGES);
    assert.equal(byHref(it, "/progetti/rifiuti-urbani")[1], "Rifiuti urbani");
  });
});

describe("lotto 5: indice inglese", () => {
  it("lingua del testo separata dalla lingua della destinazione (precisazione 1)", () => {
    const items = en();
    assert.ok(items.every((x) => x.length === 7));
    // Testo inglese, destinazione inglese.
    assert.deepEqual(byHref(items, "/en/projects/rifiuti-urbani").slice(5), ["", ""]);
    // Testo italiano, destinazione inglese: lang="it" sì, hreflang e « · IT» no.
    assert.deepEqual(byHref(items, "/en/projects/costituzione-italiana").slice(5), ["it", ""]);
    // Slug come nome: identificatore, senza lingua.
    assert.deepEqual(byHref(items, "/en/projects/open-siope").slice(5), ["", ""]);
    // Pagina italiana: destinazione marcata.
    assert.deepEqual(byHref(items, "/dataset/farmacie").slice(5), ["it", "it"]);
    for (const x of items) assert.equal(x[6], x[3].startsWith("/en/") ? "" : "it", x[3]);
  });

  it("dataset con scheda inglese: la voce porta alla scheda (D-L5-3), senza duplicati (precisazione 2)", () => {
    const items = en();
    assert.equal(byHref(items, "/en/data-cards/anac-bandi-gara")[1], "ANAC tenders");
    assert.equal(byHref(items, "/en/data-cards/eurostat-crime-nuts3")[1], "Reported thefts in Europe");
    assert.equal(byHref(items, "/dataset/anac-bandi-gara"), undefined);
    assert.equal(items.find((x) => x[3] === "/dataset/bozza"), undefined, "non pubblicato");
    const hrefs = items.map((x) => x[3]);
    assert.equal(new Set(hrefs).size, hrefs.length);
  });

  it("pagine principali, temi, viste incrociate e guide dalla tabella delle rotte", () => {
    const items = en();
    assert.equal(byHref(items, "/en/explore")[1], "Explore");
    assert.equal(byHref(items, "/en/methodology/documentation/")[2], "Open source tools & dataset.yml contract");
    assert.equal(byHref(items, "/en/themes/sanita")[1], "Health");
    assert.deepEqual(byHref(items, "/cross-views/entrate-vs-spese").slice(1, 3), ["Entrate vs Spese", "Cross-dataset views"]);
    assert.equal(byHref(items, "/en/methodology/documentation/glossario")[1], "Glossary");
  });

  it("guide del blocco B e FAQ entrano da sole quando sono pubblicate (precisazione 5)", () => {
    // Oggi agenti-ai non è tradotta: resta italiana e marcata, anche se il manifest la elenca.
    assert.deepEqual(byHref(en(), "/metodo/documentazione/agenti-ai").slice(1), ["Agenti AI nel Lab", "Methodology", "/metodo/documentazione/agenti-ai", byHref(en(), "/metodo/documentazione/agenti-ai")[4], "it", "it"]);
    // Quando la rotta la pubblica (slug tradotto), la voce passa all'inglese senza altri elenchi.
    const route = routeById("documentation-guide");
    route.slugs.push("agenti-ai");
    try {
      const x = byHref(en(), "/en/methodology/documentation/agenti-ai");
      assert.deepEqual([x[1], x[5], x[6]], ["AI agents in the Lab", "", ""]);
    } finally {
      route.slugs.splice(route.slugs.indexOf("agenti-ai"), 1);
    }
  });

  it("ricerca bilingue nel testo (D-L5-2): accenti, maiuscole, slug e termini italiani", () => {
    const items = en();
    for (const q of ["sanita", "Sanità", "SANITÀ", "health"]) assert.ok(searchIndex(items, q).pages.some((x) => x[3] === "/en/themes/sanita"), q);
    assert.ok(searchIndex(items, "rifiuti").projects.some((x) => x[3] === "/en/projects/rifiuti-urbani"));
    assert.ok(searchIndex(items, "municipal waste").projects.some((x) => x[3] === "/en/projects/rifiuti-urbani"));
    assert.ok(searchIndex(items, "rifiuti-urbani").projects.length === 1);
    assert.ok(searchIndex(items, "furti").datasets.some((x) => x[3] === "/en/data-cards/eurostat-crime-nuts3"));
  });

  it("lo script della shell normalizza apostrofi e trattini prima del confronto", () => {
    const s = shellScript("en");
    assert.match(s, /\.replace\(\/\[\\u2018\\u2019\\u00b4'_-\]\/g," "\)/);
    assert.match(s, /items\.forEach\(function\(it\)\{it\[4\]=norm\(it\[4\]\)\}\)/);
  });
});

describe("lotto 5: alternates(path), preparazione di U-06 (precisazione 6)", () => {
  it("solo controparti che esistono", () => {
    assert.deepEqual(alternates("/esplora"), { it: "/esplora", en: "/en/explore" });
    assert.deepEqual(alternates("/en/explore"), { en: "/en/explore", it: "/esplora" });
    assert.deepEqual(alternates("/metodo/documentazione/glossario"), { it: "/metodo/documentazione/glossario", en: "/en/methodology/documentation/glossario" });
    assert.deepEqual(alternates("/metodo/documentazione/agenti-ai"), { it: "/metodo/documentazione/agenti-ai" });
    assert.deepEqual(alternates("/dataset/farmacie"), { it: "/dataset/farmacie" });
    assert.deepEqual(alternates("/progetti/ecosistema"), { it: "/progetti/ecosistema" });
    assert.equal(alternates("/cross-views/entrate-vs-spese"), null);
  });
});
