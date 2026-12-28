/**
 * U-05 lotto 5 (D-G): ricerca per lingua e preparazione di U-06.
 * D-L5-1…6 e precisazioni del §10 di U05_LOTTO5_PIANO.md.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { buildSearchIndex, corePages, CORE_PAGES, searchIndex } from "../scripts/search-index.mjs";
import { shellScript } from "../scripts/shell.mjs";
import { alternates, isMigrated, routeById } from "../src/import/i18n/routes.js";

const catalog = {
  datasets: [
    { slug: "a", url_slug: "anac-bandi-gara", name: "Bandi di gara ANAC", name_en: "ANAC tenders", description: "Bandi pubblici", published: true, has_page: true, page_url: "/dataset/anac-bandi-gara", has_card: true, source_id: "anac", period: { start: 2020, end: 2024 } },
    { slug: "b", url_slug: "farmacie", name: "Farmacie", description: "Elenco dell'istruzione sanitaria", published: true, has_page: true, page_url: "/dataset/farmacie", has_card: false, source_id: "minsal" },
    { slug: "c", url_slug: "eurostat-crime-nuts3", name: "Furti in Europa", name_en: "Reported thefts in Europe", published: true, page_url: "/schede/eurostat-crime-nuts3", has_card: true, source_id: "eurostat" },
    { slug: "d", url_slug: "bozza", name: "Bozza", published: false, has_page: true, page_url: "/dataset/bozza" },
  ],
};
const projects = { projects: [
  { slug: "rifiuti-urbani", name: "Rifiuti urbani", name_en: "Municipal waste", description: "Produzione di rifiuti", domain: "ambiente", sources: ["ispra"] },
  { slug: "open-siope", name: "open-siope", description: "Spesa pubblica" },
  { slug: "costituzione-italiana", name: "Costituzione italiana", description: "Testo della Costituzione" },
] };
const pages = [
  { name: "Temi", pages: [{ name: "Sanità", path: "/temi/sanita" }] },
  // Come la sidebar reale: le pagine dei dataset stanno sotto il loro tema (review di Gabri su DE#385).
  { name: "Finanza pubblica", pages: [{ name: "Bandi di gara ANAC", path: "/dataset/anac-bandi-gara" }, { name: "Farmacie", path: "/dataset/farmacie" }] },
  { name: "Visioni incrociate", pages: [{ name: "Entrate vs Spese", path: "/cross-views/entrate-vs-spese" }] },
  { name: "Metodo", pages: [{ name: "Glossario", path: "/metodo/documentazione/glossario" }, { name: "Guida di prova", path: "/metodo/documentazione/guida-di-prova" }] },
];
const themes = [{ slug: "sanita", name: "Sanità", name_en: "Health" }];
const manifest = { pages_en: [{ slug: "glossario", title: "Glossary", path: "/en/methodology/documentation/glossario" }, { slug: "guida-di-prova", title: "Test guide", path: "/en/methodology/documentation/guida-di-prova" }] };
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

  it("dataset con scheda inglese: la voce porta alla scheda (D-L5-3), o alla pagina unificata se migrato, senza duplicati (precisazione 2)", () => {
    const items = en();
    assert.equal(byHref(items, "/en/data-cards/anac-bandi-gara")[1], "ANAC tenders");
    assert.equal(byHref(items, "/en/catalog/eurostat-crime-nuts3")[1], "Reported thefts in Europe");
    for (const old of ["/en/data-cards/eurostat-crime-nuts3", "/schede/eurostat-crime-nuts3"]) assert.equal(byHref(items, old), undefined, old);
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
    // Una guida senza testo inglese (slug fittizio, fuori da documentation-guide) resta italiana e marcata, anche se il manifest la elenca.
    assert.deepEqual(byHref(en(), "/metodo/documentazione/guida-di-prova").slice(1), ["Guida di prova", "Methodology", "/metodo/documentazione/guida-di-prova", byHref(en(), "/metodo/documentazione/guida-di-prova")[4], "it", "it"]);
    // Quando la rotta la pubblica (slug tradotto), la voce passa all'inglese senza altri elenchi.
    const route = routeById("documentation-guide");
    route.slugs.push("guida-di-prova");
    try {
      const x = byHref(en(), "/en/methodology/documentation/guida-di-prova");
      assert.deepEqual([x[1], x[5], x[6]], ["Test guide", "", ""]);
    } finally {
      route.slugs.splice(route.slugs.indexOf("guida-di-prova"), 1);
    }
  });

  it("ricerca bilingue nel testo (D-L5-2): accenti, maiuscole, slug e termini italiani", () => {
    const items = en();
    for (const q of ["sanita", "Sanità", "SANITÀ", "health"]) assert.ok(searchIndex(items, q).pages.some((x) => x[3] === "/en/themes/sanita"), q);
    assert.ok(searchIndex(items, "rifiuti").projects.some((x) => x[3] === "/en/projects/rifiuti-urbani"));
    assert.ok(searchIndex(items, "municipal waste").projects.some((x) => x[3] === "/en/projects/rifiuti-urbani"));
    assert.ok(searchIndex(items, "rifiuti-urbani").projects.length === 1);
    assert.ok(searchIndex(items, "furti").datasets.some((x) => x[3] === "/en/catalog/eurostat-crime-nuts3"));
  });

  it("lo script della shell normalizza apostrofi e trattini prima del confronto", () => {
    const s = shellScript("en");
    assert.match(s, /\.replace\(\/\[\\u2018\\u2019\\u00b4'_-\]\/g," "\)/);
    assert.match(s, /items\.forEach\(function\(it\)\{it\[4\]=norm\(it\[4\]\)\}\)/);
  });
});

describe("lotto 5: un dataset, una voce (review di Gabri su DE#385)", () => {
  it("pagina dataset e scheda inglese nella sidebar: una sola voce, verso la scheda, senza sottotitoli di sezione italiani", () => {
    const items = en();
    for (const ds of catalog.datasets.filter((d) => d.published)) {
      const hits = items.filter((x) => [ds.page_url, `/en/data-cards/${ds.url_slug}`, `/en/catalog/${ds.url_slug}`].includes(x[3]));
      assert.equal(hits[0]?.[3].startsWith("/en/catalog/"), isMigrated(ds.url_slug), ds.url_slug);
      assert.equal(hits.length, 1, ds.url_slug);
      assert.equal(hits[0][0], "datasets", ds.url_slug);
    }
    assert.ok(!items.some((x) => x[2] === "Finanza pubblica"), "sottotitolo di sezione italiano non marcato");
  });
});

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// FU-L5-CI-SNAPSHOT (U-06 PR A): il job `integration` costruisce con i loader e
// imposta DCL_REAL_DATA_DIRS (cartelle in cui cercare i dati reali, in ordine).
// Con la variabile impostata i dati sono obbligatori: se mancano il test fallisce
// con un errore esplicito invece di essere saltato. Senza variabile (job
// `offline`, sviluppo locale) il comportamento è quello di prima: dati dello
// snapshot in src/data, test saltato se non installato.
const REQUIRED_DIRS = (process.env.DCL_REAL_DATA_DIRS || "").split(",").map((s) => s.trim()).filter(Boolean);
const DATA_DIRS = REQUIRED_DIRS.length ? REQUIRED_DIRS : ["src/data"];
const findData = (name) => DATA_DIRS.map((d) => join(ROOT, d, name)).find((p) => existsSync(p)) ?? null;
const snapshotInstalled = Boolean(findData("catalog.json") && findData("projects.json"));
describe("lotto 5: indice inglese sui dati reali dello snapshot", () => {
  it("ogni dataset pubblicato una sola volta, href unici, stessi dataset dell'indice italiano", { skip: !snapshotInstalled && !REQUIRED_DIRS.length && "snapshot non installato" }, () => {
    const read = (p) => JSON.parse(readFileSync(p, "utf-8"));
    const need = (name) => {
      const p = findData(name);
      if (!p) throw new Error(`${name} assente in ${DATA_DIRS.join(", ")}: impossibile verificare l'indice sui dati reali`);
      return p;
    };
    const realCatalog = read(need("catalog.json"));
    const realProjects = read(need("projects.json"));
    const realManifest = read(join(ROOT, "catalog/content-manifest.json"));
    const themesPath = findData("themes.json");
    const realThemes = themesPath ? read(themesPath) : null;
    const published = realCatalog.datasets.filter((d) => d.published && d.page_url);
    // Sidebar come quella del config: le pagine dei dataset sotto il loro tema.
    const byTheme = {};
    for (const d of published) (byTheme[d.theme_name || "Altro"] ??= []).push({ name: d.name, path: d.page_url });
    const realPages = Object.entries(byTheme).map(([name, list]) => ({ name, pages: list }));
    const items = buildSearchIndex({ catalog: realCatalog, projects: realProjects, pages: realPages, locale: "en", manifest: realManifest, themes: realThemes });
    const itItems = buildSearchIndex({ catalog: realCatalog, projects: realProjects, pages: realPages });
    const hrefs = items.map((x) => x[3]);
    assert.equal(new Set(hrefs).size, hrefs.length, "href duplicati");
    for (const d of published) {
      const hits = items.filter((x) => x[3] === d.page_url || (d.url_slug && x[3] === `/en/data-cards/${d.url_slug}`));
      assert.equal(hits.length, 1, `${d.url_slug}: ${hits.length} voci`);
    }
    assert.equal(items.filter((x) => x[0] === "datasets").length, itItems.filter((x) => x[0] === "datasets").length);
    assert.equal(items.filter((x) => x[0] === "datasets").length, published.length);
  });
});

describe("lotto 5: alternates(path), preparazione di U-06 (precisazione 6)", () => {
  it("solo controparti che esistono", () => {
    assert.deepEqual(alternates("/esplora"), { it: "/esplora", en: "/en/explore" });
    assert.deepEqual(alternates("/en/explore"), { en: "/en/explore", it: "/esplora" });
    assert.deepEqual(alternates("/metodo/documentazione/glossario"), { it: "/metodo/documentazione/glossario", en: "/en/methodology/documentation/glossario" });
    assert.deepEqual(alternates("/metodo/documentazione/guida-di-prova"), { it: "/metodo/documentazione/guida-di-prova" });
    assert.deepEqual(alternates("/dataset/farmacie"), { it: "/dataset/farmacie" });
    assert.deepEqual(alternates("/progetti/ecosistema"), { it: "/progetti/ecosistema" });
    assert.equal(alternates("/cross-views/entrate-vs-spese"), null);
  });
});
