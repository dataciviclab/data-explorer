/**
 * U-05 lotto 3: template condivisi IT/EN e page loader (D-G, finding di
 * data-explorer#361), più i follow-up delle review sulla tabella delle rotte.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { counterpartHref, localizedHref, resolveRoute } from "../src/import/i18n/routes.js";
import { renderExplorePage, TEXT as EXPLORE } from "../src/import/pages/explore.js";
import { renderCatalogPage, TEXT as CATALOG } from "../src/import/pages/catalog.js";
import { renderProjectsIndexPage, TEXT as PROJECTS } from "../src/import/pages/projects-index.js";
import { renderDataCardsIndexPage, TEXT as CARDS } from "../src/import/pages/data-cards-index.js";
import { renderThemePage, TEXT as THEME } from "../src/import/pages/theme.js";
import { renderDataCardPage, TEXT as DATA_CARD } from "../src/import/pages/data-card.js";
import { filePrefix, pageText, rootPrefix } from "../src/import/pages/page-kit.js";
import { clearPageLoaderCache, pageLoaders } from "../scripts/generate-config.mjs";
import { pageExistsIn } from "../scripts/check-url-map.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** Pagine generate dai template: page loader, cartella, render, testi. */
const PAGES = [
  { loader: "esplora.md.js", path: "/esplora", enLoader: "en/explore", enDir: "en", render: renderExplorePage, text: EXPLORE, imports: ["import/explorer.js"], files: ["catalog.json", "themes.json", "osservatorio.json"] },
  { loader: "catalogo.md.js", path: "/catalogo", enLoader: "en/catalog", enDir: "en", render: renderCatalogPage, text: CATALOG, imports: ["import/explorer.js"], files: ["catalog.json", "themes.json"] },
  { loader: "progetti/index.md.js", path: "/progetti/", enLoader: "en/projects/index", enDir: "en/projects", render: renderProjectsIndexPage, text: PROJECTS, imports: ["import/projects.js"], files: ["projects.json", "catalog.json"] },
  { loader: "schede/index.md.js", path: "/schede/", enLoader: "en/data-cards/index", enDir: "en/data-cards", render: renderDataCardsIndexPage, text: CARDS, imports: [], files: ["cards.json"] },
  { loader: "temi/[slug].md.js", path: "/temi/sanita", enLoader: "en/themes/[slug]", enDir: "en/themes", render: renderThemePage, text: THEME, imports: ["import/explorer.js"], files: ["catalog.json", "themes.json"] },
  { loader: "schede/[slug].md.js", path: "/schede/entrate-stato", enLoader: "en/data-cards/[slug]", enDir: "en/data-cards", render: renderDataCardPage, text: DATA_CARD, imports: ["import/format-utils.js", "import/geo-utils.js", "import/block-frame.js", "import/dataset-detail.js", "import/geometrie.js"], files: ["cards.json", "regioni.topojson", "nuts3-2021-60M.geojson"] },
];

/** Testi uguali nelle due lingue ammessi: solo identificatori (regola NEUTRAL). */
const SAME_IN_BOTH = new Set();

/** Stesse chiavi, stessi tipi, stesse firme e stessi valori delle opzioni; testi tradotti. */
function assertParallel(it, en, where) {
  assert.deepEqual(Object.keys(en).sort(), Object.keys(it).sort(), `${where}: chiavi`);
  for (const key of Object.keys(it)) {
    const [a, b] = [it[key], en[key]];
    assert.equal(typeof b, typeof a, `${where}.${key}: tipo`);
    if (typeof a === "function") {
      assert.equal(b.length, a.length, `${where}.${key}: argomenti`);
      const probe = typeof a({}) === "string" ? { total: "1", published: "2", active: "3", reference: "4", shown: "5" } : "6";
      const [x, y] = [a(probe), b(probe)];
      for (const value of typeof probe === "string" ? [probe] : Object.values(probe)) {
        assert.equal(x.includes(value), y.includes(value), `${where}.${key}: segnaposto ${value}`);
      }
    } else if (Array.isArray(a)) {
      assert.deepEqual(b.map(([v]) => v), a.map(([v]) => v), `${where}.${key}: valori delle opzioni`);
      b.forEach(([, label], i) => assert.notEqual(label, a[i][1], `${where}.${key}: ${label} non tradotto`));
    } else if (!/Comment$/.test(key) && key !== "tabTitle") {
      assert.ok(b.trim(), `${where}.${key}: vuoto`);
      if (!SAME_IN_BOTH.has(a)) assert.notEqual(b, a, `${where}.${key}: uguale all'italiano`);
    }
  }
}

describe("lotto 3: page loader e template condivisi", () => {
  it("ogni page loader di src/ è un template condiviso censito qui", () => {
    const published = PAGES.filter((p) => resolveRoute(p.path).route.translated).map((p) => `${p.enLoader}.md.js`);
    // B3: la scheda progetto inglese ha un page loader senza controparte italiana
    // (l'italiano è la pagina generata dal job dati), verificato in i18n-lotto3-b3.
    const projectDetail = resolveRoute("/progetti/x").route.translated ? ["en/projects/[slug].md.js"] : [];
    // F1 lotto 1: pagina unificata del dataset, verificata in dataset-detail.
    const datasetPages = ["catalogo/[slug].md.js", "en/catalog/[slug].md.js"];
    // I-17: Osservatori, scheda fonte e Visualizzazioni, verificate in observatory.test.mjs.
    const observatory = ["osservatori.md.js", "osservatori/[slug].md.js", "visualizzazioni.md.js", "en/observatories.md.js", "en/observatories/[slug].md.js", "en/visualizations.md.js"];
    assert.deepEqual(pageLoaders(), [...PAGES.map((p) => p.loader), ...published, ...projectDetail, ...datasetPages, ...observatory].sort());
  });

  for (const page of PAGES) {
    it(`${page.loader}: il loader stampa il template italiano, senza markup proprio`, () => {
      const loader = readFileSync(join(ROOT, "src", page.loader), "utf-8");
      assert.match(loader, /emit\(render\w+\("it"\)\);/);
      assert.ok(!loader.includes("<div"), "il markup sta nel template, non nel loader");
      assert.ok(!existsSync(join(ROOT, "src", page.loader.replace(/\.js$/, ""))), "nessun .md accanto al loader: Framework preferirebbe il file statico");
    });

    it(`${page.loader}: rendering deterministico, frontmatter e blocco di codice`, () => {
      const md = page.render("it");
      assert.equal(md, page.render("it"));
      assert.match(md, /^---\ntitle: .+\n(?:.*\n)*?---\n/);
      assert.ok(!/\r/.test(md));
      const dir = dirname(page.loader) === "." ? "" : dirname(page.loader);
      for (const target of page.imports) {
        assert.ok(md.includes(`from "${rootPrefix(dir)}${target}"`), target);
        assert.ok(existsSync(join(ROOT, "src", target)), target);
      }
      for (const file of page.files) {
        assert.ok(md.includes(`FileAttachment("${filePrefix(dir)}data/${file}")`), file);
      }
    });

    it(`${page.loader}: testi inglesi rivisti completi e paralleli all'italiano`, () => {
      // Solo italiano e inglese rivisto (G3); nessuna lingua generata a runtime.
      assert.deepEqual(Object.keys(page.text).sort(), ["en", "it"]);
      assertParallel(page.text.it, page.text.en, page.loader);
      const en = page.render("en");
      assert.equal(en, page.render("en"));
      assert.match(en, /^---\ntitle: .+\n(?:.*\n)*?---\n/);
      assert.doesNotMatch(en, /undefined|\[object |NaN/);
      for (const target of page.imports) assert.ok(en.includes(`from "${rootPrefix(page.enDir)}${target}"`), target);
      for (const file of page.files) assert.ok(en.includes(`FileAttachment("${filePrefix(page.enDir)}data/${file}")`), file);
    });

    it(`${page.path}: la versione inglese esiste solo se la rotta è tradotta`, () => {
      const route = resolveRoute(page.path).route;
      // L3-3: blocco 1 Esplora e Catalogo, blocco 2.1 Temi, blocco 2.2 Schede, blocco 3 Progetti.
      assert.equal(route.translated, ["explorer", "catalog", "themes", "data-cards", "data-card", "projects"].includes(route.id), route.id);
      assert.ok(!existsSync(join(ROOT, "src", `${page.enLoader}.md`)), `${page.enLoader}.md`);
      assert.equal(existsSync(join(ROOT, "src", `${page.enLoader}.md.js`)), route.translated, `${page.enLoader}.md.js`);
    });

    it(`${page.path}: la pagina resta raggiungibile per check-url-map`, () => {
      const rel = page.path === "/temi/sanita" ? "/temi/[slug]" : page.path === "/schede/entrate-stato" ? "/schede/[slug]" : page.path.replace(/\/$/, "/index");
      assert.ok(pageExistsIn(ROOT)(rel), rel);
    });
  }

  it("i page loader e i template importano solo moduli locali, senza rete né ambiente", () => {
    const seen = new Set();
    const visit = (file) => {
      if (seen.has(file)) return;
      seen.add(file);
      const code = readFileSync(file, "utf-8");
      assert.doesNotMatch(code, /\bfetch\(|process\.env|Date\.now|new Date\(|Math\.random/, file);
      for (const [, spec] of code.matchAll(/^import [^;]*? from "([^"]+)";$/gm)) {
        assert.ok(spec.startsWith("."), `${file}: import non locale ${spec}`);
        visit(resolve(dirname(file), spec));
      }
    };
    for (const page of PAGES) visit(join(ROOT, "src", page.loader));
    assert.ok(seen.size >= PAGES.length + 4);
  });

  it("pageText rifiuta una lingua senza testi e normalizza le lingue sconosciute", () => {
    const texts = { it: { a: 1 } };
    assert.equal(pageText(texts, "it", "x").a, 1);
    assert.equal(pageText(texts, "fr", "x").a, 1, "lingua sconosciuta → italiano");
    assert.throws(() => pageText(texts, "en", "x"), /x: testi «en» assenti/);
    assert.equal(rootPrefix(""), "./");
    assert.equal(rootPrefix("en"), "../");
    assert.equal(rootPrefix("en/themes"), "../../");
    assert.equal(filePrefix(""), "");
    assert.equal(filePrefix("progetti"), "../");
  });
});

describe("lotto 3: cache dei page loader (L3-F06)", () => {
  it("clearPageLoaderCache toglie solo l'output in cache dei page loader", () => {
    const root = mkdtempSync(join(tmpdir(), "dcl-pl-"));
    try {
      const put = (rel, text = "x") => {
        mkdirSync(dirname(join(root, rel)), { recursive: true });
        writeFileSync(join(root, rel), text);
      };
      put("src/esplora.md.js");
      put("src/temi/[slug].md.js");
      put("src/chi-siamo.md");
      put("src/.observablehq/cache/esplora.md", "vecchio");
      put("src/.observablehq/cache/temi/sanita.md", "vecchio");
      put("src/.observablehq/cache/temi/giustizia.md", "vecchio");
      put("src/.observablehq/cache/data/catalog.json", "{}");
      assert.deepEqual(clearPageLoaderCache(root), ["esplora.md.js", "temi/[slug].md.js"]);
      assert.ok(!existsSync(join(root, "src/.observablehq/cache/esplora.md")));
      assert.ok(!existsSync(join(root, "src/.observablehq/cache/temi/sanita.md")), "output parametrici tolti");
      assert.ok(!existsSync(join(root, "src/.observablehq/cache/temi/giustizia.md")));
      assert.ok(existsSync(join(root, "src/.observablehq/cache/data/catalog.json")), "la cache dei dati resta");
      assert.deepEqual(clearPageLoaderCache(root), [], "idempotente");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("tabella delle rotte: copertura dichiarata (review di DE#361)", () => {
  it("viste incrociate non sono in tabella: selettore EN «non disponibile» (le guide entrano col lotto 4)", () => {
    assert.equal(resolveRoute("/cross-views/entrate-vs-spese"), null);
    assert.equal(resolveRoute("/metodo/documentazione/glossario").route.id, "documentation-guide");
    assert.equal(counterpartHref("/cross-views/entrate-vs-spese", "en"), null);
  });

  it("rotte parametriche: risoluzione nelle due lingue, slug invariato", () => {
    assert.deepEqual(resolveRoute("/temi/sanita").params, { slug: "sanita" });
    assert.equal(resolveRoute("/temi/sanita").route.id, "themes");
    const en = resolveRoute("/en/data-cards/entrate-stato");
    assert.equal(en.locale, "en");
    assert.equal(en.route.id, "data-card");
    assert.deepEqual(en.params, { slug: "entrate-stato" });
  });

  it("rotte senza controparte: nessun link EN, l'inglese porta all'italiano", () => {
    // Dal blocco 3 le schede progetto sono tradotte; restano italiani il
    // segnaposto /progetti/ecosistema (rotta esplicita) e le dashboard.
    assert.equal(counterpartHref("/progetti/ecosistema", "en"), null);
    assert.equal(resolveRoute("/progetti/ecosistema").route.id, "project-ecosystem");
    assert.deepEqual(localizedHref("project-detail", "en", { slug: "open-inps" }), { href: "/en/projects/open-inps", hreflang: "en" });
    assert.deepEqual(localizedHref("data-card", "it", { slug: "entrate-stato" }), { href: "/schede/entrate-stato", hreflang: "it" });
    assert.equal(resolveRoute("/dataset/farmacie").route.en, null, "dashboard senza versione inglese");
  });
});
