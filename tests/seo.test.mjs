/**
 * Test offline del passo SEO post-build (U-06, PR A): inventario, canonical,
 * hreflang, sitemap, lastmod, robots, sicurezza e idempotenza. Solo fixture:
 * nessuno snapshot, nessun build, nessuna rete (job `offline`).
 *
 * Sostituisce `tests/sitemap.test.mjs` (sitemap provvisoria di U-04): i tre
 * controlli di allora (`routeOf`, `sitemapXml`, `isNoindex`) hanno qui il loro
 * equivalente, segnato con «[ex sitemap.test]».
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  MARK_END,
  MARK_START,
  SNAPSHOT_BOOTSTRAP,
  afterHead,
  applyHead,
  buildInventory,
  dataFilesOf,
  dataLastmod,
  headBlock,
  readPage,
  robotsTxt,
  routeOf,
  runSeo,
  siteOrigin,
  sitemapXml,
  stripManaged,
} from "../scripts/seo.mjs";
import { routeById } from "../src/import/i18n/routes.js";
import { MIGRATED_PAGES, migratedPages } from "./migrated-fixture.mjs";

const SITE = "https://explorer.dataciviclab.org";
const doc = (lang, head = "", body = "<main><p>contenuto</p></main>") =>
  `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<title>Pagina</title>${head}\n</head>\n<body>${body}</body>\n</html>\n`;
const NOINDEX = '<meta name="robots" content="noindex">';

/** Build minimo: una coppia, pagine monolingua legittime, una pagina tecnica, una noindex e gli slug migrati con i loro rimandi. */
function basePages() {
  return [
    { rel: "esplora.html", html: doc("it") },
    { rel: "en/explore.html", html: doc("en") },
    { rel: "index.html", html: doc("it") },
    { rel: "en/index.html", html: doc("en") },
    { rel: "dataset/farmacie.html", html: doc("it", "", '<script>registerFile("../data/farmacie.json", {})</script>') },
    { rel: "cross-views/entrate-vs-spese.html", html: doc("it") },
    { rel: "metodo/documentazione/guida-di-prova.html", html: doc("it") },
    { rel: "progetti/ecosistema.html", html: doc("it", NOINDEX) },
    { rel: "data/README.html", html: doc("it") },
    { rel: "404.html", html: doc("it") },
    ...migratedPages((lang) => doc(lang)),
  ];
}
const byPath = (records) => new Map(records.map((r) => [r.path, r]));

describe("percorsi e host", () => {
  it("[ex sitemap.test] routeOf traduce i file costruiti in percorsi pubblici", () => {
    assert.equal(routeOf("index.html"), "/");
    assert.equal(routeOf("chi-siamo.html"), "/chi-siamo");
    assert.equal(routeOf("progetti/index.html"), "/progetti/");
    assert.equal(routeOf("metodo/documentazione/glossario.html"), "/metodo/documentazione/glossario");
    assert.equal(routeOf("en/index.html"), "/en/");
    assert.equal(routeOf("404.html"), null);
  });

  it("host: solo https, senza percorso, credenziali, porta, query o frammento (D-U06-18)", () => {
    assert.equal(siteOrigin("https://explorer.dataciviclab.org"), SITE);
    assert.equal(siteOrigin("https://explorer.dataciviclab.org/"), SITE);
    for (const bad of [
      "http://explorer.dataciviclab.org",
      "https://explorer.dataciviclab.org/sub",
      "https://u:p@explorer.dataciviclab.org",
      "https://explorer.dataciviclab.org:8443",
      "https://explorer.dataciviclab.org/?q=1",
      "https://explorer.dataciviclab.org/#x",
      "non un url",
    ]) {
      assert.throws(() => siteOrigin(bad), /DCL_SITE_URL/, bad);
    }
  });

  it("host non valido: l'inventario fallisce invece di produrre URL sbagliati", () => {
    assert.throws(() => buildInventory(basePages(), { site: "http://example.org" }), /https/);
  });
});

describe("lettura del documento (parse5)", () => {
  it("[ex sitemap.test] noindex: meta robots noindex sì, testo o commenti no", () => {
    assert.equal(readPage(doc("it", NOINDEX)).noindex, true);
    assert.equal(readPage(doc("it", '<meta name="robots" content="noindex, follow">')).noindex, true);
    assert.equal(readPage(doc("it", '<meta name="ROBOTS" content="NOINDEX">')).noindex, true);
    assert.equal(readPage(doc("it", '<meta name="description" content="noindex nel testo">')).noindex, false);
    assert.equal(readPage(doc("it", "<!-- <meta name=\"robots\" content=\"noindex\"> -->")).noindex, false);
    assert.equal(readPage(doc("it")).noindex, false);
  });

  it("file di dati letti dalla pagina, risolti dal percorso del sorgente", () => {
    assert.deepEqual(dataFilesOf("dataset/entrate-stato.html", ["../data/bdap-entrate.json"]), ["src/data/bdap-entrate.json"]);
    assert.deepEqual(dataFilesOf("en/data-cards/x.html", ["../../data/cards.json", "../../data/regioni.topojson"]), [
      "src/data/cards.json",
      "src/data/regioni.topojson",
    ]);
    assert.deepEqual(dataFilesOf("index.html", ["./import/x.js", "npm:d3"]), []);
  });
});

describe("coppie hreflang (D-U06-1)", () => {
  it("coppia verificata: hreflang reciproci, autoreferenziali, assoluti, x-default = IT", () => {
    const { records, errors } = buildInventory(basePages(), { site: SITE });
    assert.deepEqual(errors, []);
    const m = byPath(records);
    const it_ = m.get("/esplora");
    const en = m.get("/en/explore");
    const expected = { it: `${SITE}/esplora`, en: `${SITE}/en/explore`, "x-default": `${SITE}/esplora` };
    assert.deepEqual(it_.hreflang, expected);
    assert.deepEqual(en.hreflang, expected, "stesso insieme su entrambe, riferimento a sé incluso");
    assert.equal(it_.canonical, `${SITE}/esplora`);
    assert.equal(en.canonical, `${SITE}/en/explore`);
    assert.equal(it_.alternates_case, "coppia verificata");
    assert.deepEqual(m.get("/").hreflang, { it: `${SITE}/`, en: `${SITE}/en/`, "x-default": `${SITE}/` });
  });

  it("controparte legittimamente assente: nessun hreflang e nessun errore", () => {
    const { records, errors } = buildInventory(basePages(), { site: SITE });
    assert.deepEqual(errors, []);
    const m = byPath(records);
    for (const p of ["/dataset/farmacie", "/cross-views/entrate-vs-spese", "/metodo/documentazione/guida-di-prova"]) {
      assert.deepEqual(m.get(p).hreflang, {}, p);
      assert.equal(m.get(p).indexable, true, p);
      assert.match(m.get(p).alternates_case, /^monolingua/, p);
    }
  });

  it("coppia dichiarata ma controparte assente dal build (progetto senza pagina EN): errore bloccante", () => {
    const pages = [...basePages(), { rel: "progetti/nuovo-progetto.html", html: doc("it") }];
    const { errors } = buildInventory(pages, { site: SITE });
    assert.ok(errors.some((e) => /\/progetti\/nuovo-progetto: coppia dichiarata ma incoerente: controparte en \/en\/projects\/nuovo-progetto assente/.test(e)), errors.join("\n"));
  });

  it("coppia dichiarata con controparte noindex: errore bloccante", () => {
    const pages = basePages().map((p) => (p.rel === "en/explore.html" ? { ...p, html: doc("en", NOINDEX) } : p));
    const { errors } = buildInventory(pages, { site: SITE });
    assert.ok(errors.some((e) => /\/esplora: .*controparte \/en\/explore non indicizzabile/.test(e)), errors.join("\n"));
    assert.ok(errors.some((e) => /\/en\/explore: .*pagina non indicizzabile/.test(e)), errors.join("\n"));
  });

  it("canonical non auto-riferito già presente nel head: errore bloccante (elemento non gestito)", () => {
    const pages = basePages().map((p) =>
      p.rel === "en/explore.html" ? { ...p, html: doc("en", '<link rel="canonical" href="https://explorer.dataciviclab.org/esplora">') } : p
    );
    const { errors } = buildInventory(pages, { site: SITE });
    assert.ok(errors.some((e) => /\/en\/explore: elemento SEO non gestito già presente \(link rel=canonical\)/.test(e)), errors.join("\n"));
  });

  it("lingua della controparte diversa dal codice hreflang: errore bloccante", () => {
    const pages = basePages().map((p) => (p.rel === "en/explore.html" ? { ...p, html: doc("it") } : p));
    const { errors } = buildInventory(pages, { site: SITE });
    assert.ok(errors.length > 0);
  });

  it("insiemi di alternates diversi tra le due pagine: errore bloccante", () => {
    // La controparte dichiara un insieme diverso se la tabella cambia solo da un lato: simulato su una guida.
    const guide = routeById("documentation-guide");
    const saved = guide.slugs;
    const pages = [
      ...basePages(),
      { rel: "metodo/documentazione/glossario.html", html: doc("it") },
      { rel: "en/methodology/documentation/glossario.html", html: doc("en") },
    ];
    try {
      assert.deepEqual(buildInventory(pages, { site: SITE }).errors, []);
      guide.slugs = saved.filter((s) => s !== "glossario");
      const { records, errors } = buildInventory(pages, { site: SITE });
      // Senza lo slug l'italiano è monolingua; l'inglese resta in tabella ma non ha più la controparte: errore.
      assert.deepEqual(byPath(records).get("/metodo/documentazione/glossario").hreflang, {});
      assert.ok(errors.some((e) => e.startsWith("/en/methodology/documentation/glossario")), errors.join("\n"));
    } finally {
      guide.slugs = saved;
    }
  });

  it("guida aggiunta a `slugs` con la pagina EN: la coppia compare da sola", () => {
    const guide = routeById("documentation-guide");
    const saved = guide.slugs;
    const pages = [
      ...basePages(),
      { rel: "en/methodology/documentation/guida-di-prova.html", html: doc("en") },
    ];
    try {
      guide.slugs = [...saved, "guida-di-prova"];
      const { records, errors } = buildInventory(pages, { site: SITE });
      assert.deepEqual(errors, []);
      assert.equal(byPath(records).get("/metodo/documentazione/guida-di-prova").hreflang.en, `${SITE}/en/methodology/documentation/guida-di-prova`);
    } finally {
      guide.slugs = saved;
    }
  });
});

describe("indicizzabilità, sitemap e robots", () => {
  it("noindex e pagine tecniche fuori sitemap; /data/README noindex ma non bloccata (D-U06-7)", () => {
    const { records } = buildInventory(basePages(), { site: SITE });
    const m = byPath(records);
    assert.equal(m.get("/progetti/ecosistema").indexable, false);
    assert.equal(m.get("/data/README").indexable, false);
    assert.equal(m.get("/data/README").add_noindex, true);
    assert.equal(m.get("/data/README").canonical, `${SITE}/data/README`);
    assert.equal(m.has("/404"), false, "404 escluso dall'inventario");
    const xml = sitemapXml(records);
    assert.ok(!xml.includes("/progetti/ecosistema"));
    assert.ok(!xml.includes("/data/README"));
    const robots = robotsTxt(SITE);
    assert.ok(!/^Disallow/m.test(robots), "nessun Disallow: il noindex deve restare leggibile");
    assert.match(robots, /^User-agent: \*$/m);
    assert.match(robots, /^Sitemap: https:\/\/explorer\.dataciviclab\.org\/sitemap\.xml$/m);
  });

  it("[ex sitemap.test] sitemap: ogni URL una volta, ordinata, con l'host dato", () => {
    const rec = (path, extra = {}) => ({ path, canonical: `https://example.org${path}`, indexable: true, hreflang: {}, ...extra });
    const xml = sitemapXml([rec("/b"), rec("/a"), rec("/a"), rec("/"), rec("/z", { indexable: false })]);
    assert.deepEqual(xml.match(/<loc>[^<]+<\/loc>/g), [
      "<loc>https://example.org/</loc>",
      "<loc>https://example.org/a</loc>",
      "<loc>https://example.org/b</loc>",
    ]);
  });

  it("sitemap conforme allo schema: namespace, ordine loc → lastmod → xhtml:link, escaping XML", () => {
    const xml = sitemapXml([
      { path: "/a", canonical: "https://example.org/a?x=1&y=2", indexable: true, lastmod: "2026-12-17T10:42:00Z", hreflang: { it: "https://example.org/a", "x-default": "https://example.org/a" } },
    ]);
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9" xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml">/);
    assert.match(xml, /<loc>https:\/\/example\.org\/a\?x=1&amp;y=2<\/loc>\n {4}<lastmod>2026-12-17T10:42:00Z<\/lastmod>\n {4}<xhtml:link rel="alternate" hreflang="it" href="https:\/\/example\.org\/a"\/>/);
    assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;)/.test(xml), "nessuna & non codificata");
  });

  it("head e sitemap dichiarano le stesse coppie (una sola fonte)", () => {
    const { records } = buildInventory(basePages(), { site: SITE });
    const xml = sitemapXml(records);
    for (const r of records.filter((x) => x.indexable)) {
      const block = headBlock(r);
      const inHead = [...block.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
      const url = xml.split("<url>").find((u) => u.includes(`<loc>${r.canonical}</loc>`));
      const inMap = [...url.matchAll(/hreflang="([^"]+)" href="([^"]+)"/g)].map((m) => `${m[1]} ${m[2]}`);
      assert.deepEqual(inHead, inMap, r.path);
    }
  });
});

describe("lastmod (D-U06-8, D-U06-19, D-U06-20)", () => {
  const changed = "2026-12-17T10:42:00Z";
  it("dataset: data del file letto solo se cambiato dopo l'avvio degli snapshot, la più recente", () => {
    const artifacts = new Map([
      ["src/data/a.json", SNAPSHOT_BOOTSTRAP.generated_at],
      ["src/data/b.json", changed],
      ["src/data/c.json", "2026-12-15T14:24:59Z"],
      ["src/data/catalog.json", "2026-12-18T10:12:20Z"],
    ]);
    assert.deepEqual(dataLastmod(["src/data/a.json"], artifacts).lastmod, null);
    assert.match(dataLastmod(["src/data/a.json"], artifacts).reason, /invariati dall'avvio/);
    const r = dataLastmod(["src/data/a.json", "src/data/b.json", "src/data/c.json", "src/data/catalog.json"], artifacts);
    assert.equal(r.lastmod, changed, "i file condivisi non contano");
    assert.match(r.source, /data\/b\.json/);
    assert.equal(dataLastmod(["src/data/catalog.json"], artifacts).lastmod, null);
    assert.equal(dataLastmod(["src/data/b.json"], null).lastmod, null, "senza snapshot nessuna data");
  });

  it("guide: data del commit di origine solo per l'italiano; il resto omesso con motivo, mai date di build", () => {
    const pages = [
      ...basePages(),
      { rel: "metodo/documentazione/glossario.html", html: doc("it") },
      { rel: "en/methodology/documentation/glossario.html", html: doc("en") },
    ];
    const guideDates = new Map([["/metodo/documentazione/glossario", "2026-09-21T17:22:08Z"]]);
    const artifacts = new Map([["src/data/farmacie.json", changed]]);
    const { records } = buildInventory(pages, { site: SITE, guideDates, artifacts });
    const m = byPath(records);
    assert.equal(m.get("/metodo/documentazione/glossario").lastmod, "2026-09-21T17:22:08Z");
    assert.equal(m.get("/en/methodology/documentation/glossario").lastmod, null);
    assert.match(m.get("/en/methodology/documentation/glossario").lastmod_omitted, /traduzione/);
    assert.equal(m.get("/dataset/farmacie").lastmod, changed);
    for (const r of records.filter((x) => x.indexable && !x.lastmod)) assert.ok(r.lastmod_omitted, `${r.path}: motivo dell'omissione`);
    assert.equal(m.get("/esplora").lastmod, null);
  });
});

describe("head: sicurezza e idempotenza (D-U06-18)", () => {
  const record = { canonical: `${SITE}/esplora?a=1&b="2"`, hreflang: { it: `${SITE}/esplora`, "x-default": `${SITE}/esplora` } };
  const fonts = '<style>@font-face{font-family:"IBM Plex Sans"}</style><link rel="icon" href="/favicon.svg" type="image/svg+xml">';
  const html = doc("it", fonts, '<main><a href="/x">x</a><script>if (a < b) {}</script></main>');

  it("aggiunge un solo blocco, idempotente, body e resto del head intatti", () => {
    const once = applyHead(html, record);
    const twice = applyHead(once, record);
    assert.equal(twice, once, "seconda esecuzione identica byte per byte");
    assert.equal(afterHead(once), afterHead(html), "body identico");
    assert.equal(stripManaged(once), html, "head non SEO conservato");
    assert.equal(once.split(MARK_START).length - 1, 1);
    assert.ok(once.includes(fonts));
    assert.match(once, /href="https:\/\/explorer\.dataciviclab\.org\/esplora\?a=1&amp;b=&quot;2&quot;"/);
    assert.ok(once.indexOf(MARK_END) < once.indexOf("</head>"));
  });

  it("marcatori incompleti: errore, nessuna riscrittura a tentativi", () => {
    assert.throws(() => stripManaged(doc("it", `<!--${MARK_START}--><link rel="canonical" href="x">`)), /non riconoscibile/);
  });

  it("documento senza </head> esplicito: errore", () => {
    assert.throws(() => readPage("<p>senza head</p>"), /head/);
  });
});

describe("runSeo su un build di prova", () => {
  function fixtureDist() {
    const root = mkdtempSync(join(tmpdir(), "dcl-seo-"));
    const dist = join(root, "observable");
    for (const { rel, html } of basePages()) {
      const file = join(dist, rel);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, html);
    }
    return { root, dist, out: join(root, "seo") };
  }

  it("scrive head, sitemap, robots e inventario fuori dal sito; due esecuzioni identiche", () => {
    const { root, dist, out } = fixtureDist();
    try {
      const opts = { dist, outDir: out, site: SITE, artifacts: null, guideDates: new Map(), snapshot: null, data: { catalog: null, cards: null, themes: null } };
      const first = runSeo(opts);
      assert.deepEqual(first.errors, []);
      const snap = () =>
        ["esplora.html", "en/explore.html", "data/README.html", "sitemap.xml", "robots.txt"].map((f) => readFileSync(join(dist, f), "utf-8")).join("\0") +
        readFileSync(join(out, "inventory.json"), "utf-8");
      const a = snap();
      assert.equal(runSeo(opts).changed, 0, "nessuna pagina riscritta alla seconda esecuzione");
      assert.equal(snap(), a);
      assert.ok(existsSync(join(out, "inventory.json")));
      assert.ok(!existsSync(join(dist, "inventory.json")) && !existsSync(join(dist, "seo")), "inventario non pubblicato");
      assert.match(readFileSync(join(dist, "data/README.html"), "utf-8"), /<meta name="robots" content="noindex">/);
      const inv = JSON.parse(readFileSync(join(out, "inventory.json"), "utf-8"));
      assert.equal(inv.pages.length, 9 + MIGRATED_PAGES);
      for (const p of inv.pages) {
        for (const key of ["path", "canonical", "lang", "type", "indexable", "index_reason", "alternates_case", "metadata"]) assert.ok(key in p, `${p.path}: ${key}`);
        assert.ok(p.lastmod || p.lastmod_omitted, `${p.path}: lastmod o motivo`);
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("con un errore non scrive nulla", () => {
    const { root, dist, out } = fixtureDist();
    try {
      writeFileSync(join(dist, "progetti/nuovo-progetto.html"), doc("it"));
      const before = readFileSync(join(dist, "esplora.html"), "utf-8");
      const r = runSeo({ dist, outDir: out, site: SITE, artifacts: null, guideDates: new Map(), snapshot: null, data: { catalog: null, cards: null, themes: null } });
      assert.ok(r.errors.length > 0);
      assert.equal(readFileSync(join(dist, "esplora.html"), "utf-8"), before);
      assert.ok(!existsSync(join(dist, "sitemap.xml")) && !existsSync(join(out, "inventory.json")));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
