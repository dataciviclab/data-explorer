/**
 * Risolutore delle rotte dei dataset, rimandi e controllo SEO (routes.js,
 * redirects.mjs): snapshot con `page_url` vecchia, nuova, assente, slug
 * sconosciuto, IT ed EN. L'elenco degli slug migrati si passa come parametro.
 */
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { JSDOM } from "jsdom";

import { MIGRATED, alternates, counterpartHref, legacyRedirects, resolveDataset } from "../src/import/i18n/routes.js";
import { cardsPrefix, renderDataCardsIndexPage } from "../src/import/pages/data-cards-index.js";
import { VALUE_LANG, VALUE_PARTS } from "../src/import/pages/data-card.js";
import { redirectHtml, writeRedirects } from "../scripts/redirects.mjs";
import { checkPageUrl } from "../scripts/seo-meta.mjs";
import { buildInventory, pageType, redirectProblems, sitemapXml } from "../scripts/seo.mjs";
import { seoCrawl } from "../scripts/seo-crawl.mjs";
import { breadcrumbItems } from "../scripts/shell.mjs";

const SITE = "https://explorer.dataciviclab.org";
const ON = ["pil"];
const dash = { slug: "x_dash", url_slug: "dash", has_page: true, has_card: true };
const card = { slug: "x_pil", url_slug: "pil", has_page: false, has_card: true };
const href = (d, locale, migrated) => resolveDataset(d, locale, { migrated }).href;

describe("risolutore unico", () => {
  it("ordine: migrato, dashboard, scheda, nessun link", () => {
    assert.deepEqual(resolveDataset(card, "it", { migrated: ON }), { kind: "unified", href: "/catalogo/pil", hreflang: "it" });
    assert.deepEqual(resolveDataset(card, "en", { migrated: ON }), { kind: "unified", href: "/en/catalog/pil", hreflang: "en" });
    assert.equal(href({ ...card, has_page: true }, "it", ON), "/catalogo/pil", "il migrato vince sulla dashboard");
    assert.deepEqual(resolveDataset(dash, "en", { migrated: [] }), { kind: "dashboard", href: "/dataset/dash", hreflang: "it" });
    assert.deepEqual(resolveDataset(card, "en", { migrated: [] }), { kind: "card", href: "/en/data-cards/pil", hreflang: "en" });
    for (const none of [null, undefined, {}, { url_slug: "z" }, { has_page: true }]) assert.equal(resolveDataset(none).href, null);
    assert.equal(href({ url_slug: "pil" }, "it", ON), null, "migrato ma senza pagina né scheda nel catalogo");
  });

  it("page_url dello snapshot non conta: vecchia, nuova, assente o sbagliata", () => {
    for (const page_url of ["/schede/pil", "/catalogo/pil", undefined, null, "/dataset/altro"]) {
      assert.equal(href({ ...card, page_url }, "it", ON), "/catalogo/pil");
      assert.equal(href({ ...card, page_url }, "it", []), "/schede/pil");
    }
  });

  it("preferTranslated: in inglese la scheda prima della dashboard italiana, in italiano nessun effetto", () => {
    assert.equal(resolveDataset(dash, "en", { migrated: [], preferTranslated: true }).href, "/en/data-cards/dash");
    assert.equal(resolveDataset(dash, "it", { migrated: [], preferTranslated: true }).href, "/dataset/dash");
    assert.equal(resolveDataset({ ...dash, has_card: false }, "en", { migrated: [], preferTranslated: true }).hreflang, "it");
  });

  it("nessun consumatore legge page_url o compone da sé la rotta di un dataset", () => {
    // `audit.mjs` e il controllo SEO verificano il contratto dello snapshot: lì page_url è l'oggetto del test.
    const files = [
      ...["explorer", "home", "project-page", "project-detail"].map((f) => `src/import/${f}.js`),
      ...["frames", "search-index", "generate-config", "build-assistant-preview"].map((f) => `scripts/${f}.mjs`),
    ];
    for (const f of files) {
      const code = readFileSync(f, "utf-8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
      const allowed = f.endsWith("project-page.js") || f.endsWith("project-detail.js"); // campo calcolato da projectRows
      if (!allowed) assert.doesNotMatch(code, /page_url/, f);
      if (/project-|explorer|home|search-index/.test(f)) assert.doesNotMatch(code, /[`"']\/(?:dataset|schede)\/\$\{/, f);
    }
  });
});

describe("rotta della pagina unificata", () => {
  it("coppia IT/EN, tipologia e percorso di navigazione", () => {
    assert.deepEqual(alternates("/catalogo/pil"), { it: "/catalogo/pil", en: "/en/catalog/pil" });
    assert.equal(counterpartHref("/en/catalog/pil", "it"), "/catalogo/pil");
    assert.equal(pageType("/catalogo/pil"), "dataset-detail");
    assert.deepEqual(breadcrumbItems("/catalogo/pil", "PIL"), [["Home", "/"], ["Esplora", "/esplora"], ["Catalogo dataset", "/catalogo"], ["PIL", null]]);
    assert.deepEqual(breadcrumbItems("/en/catalog/pil", "GDP").map(([, h]) => h), ["/en/", "/en/explore", "/en/catalog", null]);
    assert.deepEqual(breadcrumbItems("/catalogo", "Catalogo").map(([, h]) => h), ["/", "/esplora", null], "catalogo invariato");
  });

  it("indice delle schede: con l'elenco vuoto nessun cambiamento, con slug migrati il link alla pagina unificata", () => {
    const P = { cards: "/schede/" };
    assert.equal(cardsPrefix(P, "it", []), "/schede/");
    const link = (slug) => new Function("card", `return \`${cardsPrefix(P, "it", ON)}\${card.url_slug}\``)({ url_slug: slug });
    assert.equal(link("pil"), "/catalogo/pil");
    assert.equal(link("dash"), "/schede/dash");
    if (!MIGRATED.length) assert.ok(renderDataCardsIndexPage("it").includes('<a href="/schede/${card.url_slug}">'));
  });
});

describe("rimandi", () => {
  const dirs = [];
  afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
  const tmp = () => { const d = mkdtempSync(join(tmpdir(), "dcl-rimandi-")); dirs.push(d); return d; };
  const list = legacyRedirects(ON);

  it("tre per slug migrato, nessuno con l'elenco vuoto", () => {
    assert.deepEqual(legacyRedirects([]), []);
    assert.deepEqual(list.map((r) => [r.from, r.to, r.lang]), [
      ["/schede/pil", "/catalogo/pil", "it"],
      ["/en/data-cards/pil", "/en/catalog/pil", "en"],
      ["/dataset/pil", "/catalogo/pil", "it"],
    ]);
  });

  it("documento: lingua, noindex, canonical, refresh e link; query e ancora conservate con JavaScript", () => {
    for (const r of list) {
      const text = redirectHtml(r);
      const { document } = new JSDOM(text).window;
      assert.equal(document.documentElement.lang, r.lang);
      assert.equal(document.querySelector("link[rel=canonical]").href, `${SITE}${r.to}`);
      assert.equal(document.querySelector("a").getAttribute("href"), r.to);
      assert.deepEqual(redirectProblems(text, r), []);
      let target = null;
      new Function("location", document.querySelector("script").textContent)({ search: "?a=1", hash: "#b", replace: (u) => { target = u; } });
      assert.equal(target, `${r.to}?a=1#b`);
    }
    assert.throws(() => redirectHtml({ from: "/a", to: '/b"><x', lang: "it" }), /non valido/);
  });

  it("scrittura ripetibile; una pagina vera non viene mai sostituita", () => {
    const dist = tmp();
    assert.equal(writeRedirects({ dist, redirects: [] }), 0);
    assert.deepEqual(readdirSync(dist), []);
    assert.equal(writeRedirects({ dist, redirects: list }), 3);
    assert.equal(writeRedirects({ dist, redirects: list }), 3);
    writeFileSync(join(dist, "schede/pil.html"), "<html><head></head><body>vera</body></html>");
    assert.throws(() => writeRedirects({ dist, redirects: list }), /esiste già una pagina/);
  });

  const page = (path, lang) => ({ rel: `${path.slice(1)}.html`, html: `<!DOCTYPE html><html lang="${lang}"><head><title>t</title></head><body><h1>PIL</h1><a href="${lang === "it" ? "/catalogo/pil" : "/en/catalog/pil"}">x</a></body></html>` });
  const real = [page("/catalogo/pil", "it"), page("/en/catalog/pil", "en")];
  const stubs = list.map((r) => ({ rel: `${r.from.slice(1)}.html`, html: redirectHtml(r) }));

  it("passo SEO: fuori da inventario e sitemap, coppia hreflang della pagina unificata intatta", () => {
    const { records, errors } = buildInventory([...real, ...stubs], { redirects: list });
    assert.deepEqual(errors, []);
    assert.deepEqual(records.map((r) => r.path).sort(), ["/catalogo/pil", "/en/catalog/pil"]);
    assert.ok(records.every((r) => r.alternates_case === "coppia verificata"));
    assert.doesNotMatch(sitemapXml(records), /schede|data-cards|\/dataset\//);
  });

  it("passo SEO: rimando assente, alterato o verso una pagina inesistente è un errore", () => {
    assert.match(buildInventory([...real, ...stubs.slice(1)], { redirects: list }).errors.join("\n"), /\/schede\/pil: rimando dichiarato ma assente/);
    const broken = [{ ...stubs[0], html: stubs[0].html.replace("noindex", "index") }, ...stubs.slice(1)];
    assert.match(buildInventory([...real, ...broken], { redirects: list }).errors.join("\n"), /rimando senza noindex/);
    assert.match(buildInventory(stubs, { redirects: list }).errors.join("\n"), /non è una pagina indicizzabile/);
  });

  it("crawl: verde con i rimandi, rosso se una pagina si collega a una rotta vecchia", async () => {
    const dist = tmp();
    const build = (extra = "") => {
      for (const p of real) {
        const path = `/${p.rel.replace(/\.html$/, "")}`;
        const head = `<link rel="canonical" href="${SITE}${path}"><link rel="alternate" hreflang="it" href="${SITE}/catalogo/pil"><link rel="alternate" hreflang="en" href="${SITE}/en/catalog/pil">`;
        mkdirSync(join(dist, p.rel, ".."), { recursive: true });
        writeFileSync(join(dist, p.rel), p.html.replace("</head>", `${head}</head>`).replace("</body>", `${extra}</body>`));
      }
      writeRedirects({ dist, redirects: list });
      writeFileSync(join(dist, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
      writeFileSync(join(dist, "sitemap.xml"), `<urlset><url><loc>${SITE}/catalogo/pil</loc></url><url><loc>${SITE}/en/catalog/pil</loc></url></urlset>`);
    };
    build();
    assert.deepEqual((await seoCrawl({ dist, site: SITE, redirects: list })).failures, []);
    build('<a href="/schede/pil">vecchio</a>');
    const kinds = (await seoCrawl({ dist, site: SITE, redirects: list })).failures.map((f) => f.kind);
    assert.ok(kinds.length && kinds.every((k) => k === "link interno a un rimando"), kinds.join());
  });
});

describe("page_url dello snapshot e pagina canonica", () => {
  const canon = (p) => `${SITE}${p}`;
  const rec = (path) => ({ path, structured_data: { identifier: "x_pil", url: canon(path) }, metadata_sources: {} });
  const check = (page_url, path, migrated) =>
    checkPageUrl([rec(path), rec("/schede/altro")], [{ ...card, published: true, page_url }], canon, legacyRedirects(migrated), migrated).errors;

  it("slug migrato: accettate la pagina nuova e la vecchia, che è un rimando dichiarato", () => {
    assert.deepEqual(check("/catalogo/pil", "/catalogo/pil", ON), []);
    assert.deepEqual(check("/schede/pil", "/catalogo/pil", ON), []);
    assert.deepEqual(check("/dataset/pil", "/catalogo/pil", ON), []);
  });
  it("altrimenti errore: rotta di un altro dataset, page_url assente, URL nuova senza migrazione", () => {
    assert.match(check("/schede/altro", "/catalogo/pil", ON)[0], /diverso dalla pagina canonica \/catalogo\/pil/);
    assert.match(check(undefined, "/catalogo/pil", ON)[0], /senza page_url/);
    assert.match(check("/catalogo/pil", "/schede/pil", [])[0], /senza pagina nel build/);
    assert.deepEqual(check("/schede/pil", "/schede/pil", []), []);
  });
});

describe("lingua di fonte e licenza dichiarata per ogni scheda (FU-VALUE-LANG-F1)", () => {
  const specs = readdirSync("catalog/cards", { recursive: true }).filter((f) => f.endsWith(".yml")).map((f) => {
    const text = readFileSync(join("catalog/cards", f), "utf-8");
    const field = (k) => (text.match(new RegExp(`^${k}:[ \\t]*(.*)$`, "m"))?.[1] ?? "").trim().replace(/^(["'])(.*)\1$/, "$2");
    return { file: f, slug: field("dataset"), source: field("source"), license: field("license") };
  });
  /** Campi con un valore ma senza lingua dichiarata, e porzioni che non sono nel valore. */
  const problems = (list, langs = VALUE_LANG, parts = VALUE_PARTS) => list.flatMap((s) => ["source", "license"].flatMap((k) => [
    ...(s[k] && !Object.hasOwn(langs[s.slug] ?? {}, k) ? [`${s.slug}.${k}: lingua non dichiarata`] : []),
    ...(parts[s.slug]?.[k] ?? []).filter(([text]) => !s[k].includes(text)).map(([text]) => `${s.slug}.${k}: «${text}» non è nel valore`),
  ]));

  it("ogni scheda di catalog/cards ha la sua voce e le porzioni sono nel valore", () => {
    assert.ok(specs.length >= 5 && specs.every((s) => s.slug), "schede lette");
    assert.deepEqual(problems(specs), []);
    for (const slug of [...Object.keys(VALUE_LANG), ...Object.keys(VALUE_PARTS)]) assert.ok(specs.some((s) => s.slug === slug), `${slug}: voce senza scheda`);
  });
  it("anche sui dati dello snapshot installato", { skip: !existsSync("src/data/cards.json") && "snapshot non installato" }, () => {
    assert.deepEqual(problems(Object.values(JSON.parse(readFileSync("src/data/cards.json", "utf-8")))), []);
  });
  it("il controllo fallisce su una scheda senza voce e su una porzione sbagliata", () => {
    assert.deepEqual(problems([{ slug: "nuova", source: "Fonte", license: "" }]), ["nuova.source: lingua non dichiarata"]);
    assert.equal(problems([{ slug: "eurostat_crime_nuts3", source: "Eurostat", license: "altro" }]).length, 1);
  });
});
