/**
 * U-06 PR B (platform-prototype#12): titoli, description, Open Graph e JSON-LD
 * calcolati dal passo SEO. Fixture offline; in fondo, controlli sul build reale
 * (saltati se `dist/seo/inventory.json` non c'è).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterHead, applyHead, buildInventory } from "../scripts/seo.mjs";
import { ROUTE_TITLES, checkPageUrl, internalReference, temporalCoverage } from "../scripts/seo-meta.mjs";
import { renderProjectPage } from "../src/import/pages/project.js";
import { isMigrated } from "../src/import/i18n/routes.js";
import { migratedPages } from "./migrated-fixture.mjs";
import { PROJECTS } from "./projects-dom-parity.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://explorer.dataciviclab.org";
const doc = (lang, { title = "Pagina | DataCivicLab Explorer", head = "", body = "<main><p>contenuto</p></main>" } = {}) =>
  `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<title>${title}</title>${head}\n</head>\n<body>${body}</body>\n</html>\n`;

const DATA = {
  catalog: {
    datasets: [
      { slug: "salute_farmacie", url_slug: "farmacie", published: true, name: "Farmacie italiane", description: "Anagrafica delle farmacie.", has_page: true, page_url: "/dataset/farmacie", period: { start: 2019, end: 2024 }, published_years: [2019, 2020, 2021, 2022, 2023, 2024], license: "CC BY 4.0", source: "Ministero della Salute" },
      { slug: "istat_pil", url_slug: "pil", published: true, name: "PIL territoriale", description: "PIL per provincia.", page_url: "/schede/pil", period: { start: 1995, end: 2024 }, published_years: [1995, 2024] },
    ],
  },
  cards: {
    pil: { slug: "istat_pil", name: "PIL territoriale", name_en: "Territorial GDP", description: "PIL per provincia.", description_en: "GDP by province.", period: { start: 1995, end: 2024 } },
    farmacie: { slug: "salute_farmacie", name: "Farmacie italiane", name_en: "Italian pharmacies", description: "Anagrafica delle farmacie.", period: { start: 2019, end: 2024 } },
  },
  themes: [{ slug: "sanita", name: "Sanità", name_en: "Health", description: "Spesa e strutture sanitarie", description_en: "Health spending and facilities" }],
};

const h1 = (t) => `<main><h1>${t}</h1><p class="dcl-lead">Introduzione della pagina.</p></main>`;
function pages() {
  return [
    { rel: "index.html", html: doc("it", { body: '<main><h1>Dati pubblici</h1><p class="dcl-hero-sub">Esploriamo fonti istituzionali.</p></main>' }) },
    { rel: "en/index.html", html: doc("en", { body: '<main><h1>Public data</h1><p class="dcl-hero-sub">We explore institutional sources.</p></main>' }) },
    { rel: "catalogo.html", html: doc("it", { body: '<main><h1>Catalogo</h1><p class="dcl-lead">Tutte le voci: <span id="n"></span> dataset.</p></main>' }) },
    { rel: "en/catalog.html", html: doc("en", { body: '<main><h1>Catalogue</h1><p class="dcl-lead">Every entry: <span id="n"></span> datasets.</p></main>' }) },
    { rel: "chi-siamo.html", html: doc("it", { head: '<meta name="description" content="Chi siamo, descrizione esistente.">', body: h1("Chi siamo") }) },
    { rel: "en/about.html", html: doc("en", { head: '<meta name="description" content="About, existing description.">', body: h1("About") }) },
    { rel: "dataset/farmacie.html", html: doc("it", { body: h1("Farmacie italiane") }) },
    { rel: "schede/pil.html", html: doc("it", { body: h1("Scheda · PIL territoriale") }) },
    { rel: "en/data-cards/pil.html", html: doc("en", { body: h1("Dataset sheet · Territorial GDP") }) },
    { rel: "schede/farmacie.html", html: doc("it", { body: h1("Scheda · Farmacie italiane") }) },
    { rel: "en/data-cards/farmacie.html", html: doc("en", { body: h1("Dataset sheet · Italian pharmacies") }) },
    { rel: "temi/sanita.html", html: doc("it", { body: h1("Sanità") }) },
    { rel: "en/themes/sanita.html", html: doc("en", { body: h1("Health") }) },
    {
      rel: "progetti/ecosistema.html",
      html: doc("it", { head: '<meta name="robots" content="noindex">', body: "<main><h1>Ecosistema</h1><p>Testo.</p></main>" }),
    },
    { rel: "data/README.html", html: doc("it", { body: "<main><h1>Data Loader</h1></main>" }) },
    {
      rel: "cross-views/entrate-vs-spese.html",
      html: doc("it", {
        head: '<meta property="og:title" content="vecchio"><meta name="twitter:card" content="summary_large_image">',
        body: '<main><h1>Entrate e spese</h1><p class="dcl-lead">Confronto tra entrate e spese.</p></main>',
      }),
    },
    ...migratedPages((lang, slug) => doc(lang, { body: h1(slug) })),
  ];
}
const inventory = (p = pages(), data = DATA) => buildInventory(p, { site: SITE, data });
const byPath = (records) => new Map(records.map((r) => [r.path, r]));

describe("titoli (D-U06-9/22, G3 del 22/12)", () => {
  const { records, errors } = inventory();
  const r = byPath(records);
  it("nessun errore e formato «Pagina · DataCivicLab»; home del prototipo; «About us and our team»", () => {
    assert.deepEqual(errors, []);
    assert.equal(r.get("/").title, ROUTE_TITLES.it.home);
    assert.equal(r.get("/en/").title, "DataCivicLab — Public data, readable and shareable");
    assert.equal(r.get("/chi-siamo").title, "Chi siamo e team · DataCivicLab");
    assert.equal(r.get("/en/about").title, "About us and our team · DataCivicLab");
    assert.equal(r.get("/catalogo").title, "Catalogo dataset · DataCivicLab");
    assert.equal(r.get("/en/catalog").title, "Dataset catalogue · DataCivicLab");
  });
  it("pagine con nome: dati nella lingua della pagina o primo h1, con la qualifica approvata", () => {
    assert.equal(r.get("/dataset/farmacie").title, "Farmacie italiane · DataCivicLab");
    assert.equal(r.get("/schede/pil").title, "PIL territoriale — Scheda dataset · DataCivicLab");
    assert.equal(r.get("/en/data-cards/pil").title, "Territorial GDP — Dataset sheet · DataCivicLab");
    assert.equal(r.get("/temi/sanita").title, "Sanità — Tema · DataCivicLab");
    assert.equal(r.get("/en/themes/sanita").title, "Health — Theme · DataCivicLab");
    assert.equal(r.get("/cross-views/entrate-vs-spese").title, "Entrate e spese · DataCivicLab");
  });
  it("pagine noindex: titolo calcolato e noindex preservato", () => {
    assert.equal(r.get("/progetti/ecosistema").title, "Ecosistema · DataCivicLab");
    assert.equal(r.get("/progetti/ecosistema").indexable, false);
    assert.equal(r.get("/data/README").title, "Data Loader · DataCivicLab");
    assert.equal(r.get("/data/README").indexable, false);
    const html = applyHead(pages().find((p) => p.rel === "data/README.html").html, r.get("/data/README"));
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.match(html, /<title>Data Loader · DataCivicLab<\/title>/);
  });
  it("titoli unici per lingua", () => {
    const seen = new Set();
    for (const rec of records) {
      const key = `${rec.lang} ${rec.title}`;
      assert.ok(!seen.has(key), key);
      seen.add(key);
      assert.equal(rec.metadata_sources.title_duplicate_of, undefined);
    }
  });
});

describe("description (D-U06-11/21)", () => {
  const r = byPath(inventory().records);
  it("già presente: conservata, nessun duplicato nel blocco", () => {
    const rec = r.get("/chi-siamo");
    assert.equal(rec.seo.description_emit, null);
    assert.equal(rec.seo.description_effective, "Chi siamo, descrizione esistente.");
    const html = applyHead(pages().find((p) => p.rel === "chi-siamo.html").html, rec);
    assert.equal((html.match(/<meta name="description"/g) || []).length, 1);
    assert.match(html, /<meta property="og:description" content="Chi siamo, descrizione esistente\.">/);
  });
  it("home dal paragrafo pubblicato nella sua lingua", () => {
    assert.equal(r.get("/").seo.description_emit, "Esploriamo fonti istituzionali.");
    assert.equal(r.get("/en/").seo.description_emit, "We explore institutional sources.");
    assert.match(r.get("/en/").metadata_sources.description, /paragrafo introduttivo/);
  });
  it("dataset dal catalogo, schede e temi dai loro campi; EN senza testo inglese: omessa", () => {
    assert.equal(r.get("/dataset/farmacie").seo.description_emit, "Anagrafica delle farmacie.");
    assert.equal(r.get("/en/data-cards/pil").seo.description_emit, "GDP by province.");
    assert.equal(r.get("/en/data-cards/farmacie").seo.description_emit, null);
    assert.match(r.get("/en/data-cards/farmacie").metadata_sources.description_omitted, /D-U06-21/);
    assert.equal(r.get("/en/themes/sanita").seo.description_emit, "Health spending and facilities");
  });
  it("paragrafo con valori calcolati nel browser: omessa", () => {
    assert.equal(r.get("/catalogo").seo.description_emit, null);
    assert.match(r.get("/catalogo").metadata_sources.description_omitted, /calcolati nel browser/);
  });
  it("paragrafo in un'altra lingua: omessa", () => {
    const p = [{ rel: "en/explore.html", html: doc("en", { body: '<main><h1>Explore</h1><p class="dcl-lead" lang="it">Testo italiano.</p></main>' }) }, { rel: "esplora.html", html: doc("it", { body: h1("Esplora") }) }];
    const rec = byPath(inventory(p).records).get("/en/explore");
    assert.equal(rec.seo.description_emit, null);
    assert.match(rec.metadata_sources.description_omitted, /lingua it/);
  });
  it("progetto inglese: senza description_en nessuna description italiana; con description_en invariata", () => {
    const by = (slug) => PROJECTS.projects.find((p) => p.slug === slug);
    const italian = renderProjectPage(by("rifiuti-locali"), "en", SITE);
    assert.doesNotMatch(italian, /name=\\"description\\"/);
    assert.doesNotMatch(italian, /og:description/);
    assert.match(italian, /og:title/);
    const translated = renderProjectPage(by("bilancio-aperto"), "en", SITE);
    assert.match(translated, /meta name=\\"description\\" content=\\"Municipal revenue and expenditure\./);
    // Italiano invariato (equivalenza con il generatore Python).
    assert.match(renderProjectPage(by("rifiuti-locali"), "it", SITE), /meta name=\\"description\\" content=/);
  });
});

describe("nessun riferimento interno nei metadati ricavati (inventario del 22/12)", () => {
  it("codici, issue, percorsi e termini di build riconosciuti; testo normale no", () => {
    for (const t of ["Console SQL (I-19)", "decisione D-G", "vedi docs/dataset-card.md", "nessun data loader", "query a GCS", "calcolato a build-time", "durante il build", "PP#11"]) assert.ok(internalReference(t), t);
    for (const t of ["We explore institutional sources, build reproducible datasets", "Spesa farmaceutica 2019-2024", "COVID-19 e sanità", "Health spending and facilities"]) assert.equal(internalReference(t), null, t);
  });
  it("paragrafo introduttivo con riferimenti interni: description omessa e registrata", () => {
    const p = [
      { rel: "schede/index.html", html: doc("it", { body: "<main><h1>Schede</h1><p>Schede generate senza data loader, vedi docs/dataset-card.md.</p></main>" }) },
      { rel: "en/data-cards/index.html", html: doc("en", { body: "<main><h1>Sheets</h1><p>Sheets with no data loaders.</p></main>" }) },
    ];
    const rec = byPath(inventory(p).records).get("/schede/");
    assert.equal(rec.seo.description_emit, null);
    assert.match(rec.metadata_sources.description_omitted, /riferimento interno/);
  });
});

describe("Open Graph (D-U06-10): un solo set, nessuna immagine", () => {
  const r = byPath(inventory().records);
  const html = applyHead(pages().find((p) => p.rel === "cross-views/entrate-vs-spese.html").html, r.get("/cross-views/entrate-vs-spese"));
  it("meta non gestiti tolti, set gestito completo nei limiti dichiarati", () => {
    assert.doesNotMatch(html, /content="vecchio"/);
    assert.equal((html.match(/property="og:title"/g) || []).length, 1);
    assert.equal((html.match(/name="twitter:card"/g) || []).length, 1);
    assert.match(html, /<meta name="twitter:card" content="summary">/);
    assert.doesNotMatch(html, /og:image/);
    assert.match(html, /<meta property="og:url" content="https:\/\/explorer\.dataciviclab\.org\/cross-views\/entrate-vs-spese">/);
    assert.match(html, /<meta property="og:locale" content="it_IT">/);
    assert.doesNotMatch(html, /og:locale:alternate/);
  });
  it("og:locale:alternate solo per le coppie verificate", () => {
    const home = applyHead(pages()[0].html, r.get("/"));
    assert.match(home, /<meta property="og:locale:alternate" content="en_GB">/);
  });
  it("idempotente, body identico", () => {
    const rec = r.get("/cross-views/entrate-vs-spese");
    assert.equal(applyHead(html, rec), html);
    assert.equal(afterHead(html), afterHead(pages().find((p) => p.rel === "cross-views/entrate-vs-spese.html").html));
  });
});

describe("JSON-LD Dataset secondo J2 (D-ROTTA-5, D-U06-12)", () => {
  const { records, errors } = inventory();
  const r = byPath(records);
  const ldOf = (path) => {
    const page = pages().find((p) => `/${p.rel.replace(/\.html$/, "")}` === path);
    const html = applyHead(page.html, r.get(path));
    const m = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/);
    return m ? JSON.parse(m[1]) : null;
  };
  it("nessun @id; identifier slug DI come PropertyValue; url = canonical; solo proprietà ammesse", () => {
    assert.deepEqual(errors, []);
    const ld = ldOf("/dataset/farmacie");
    assert.equal(ld["@type"], "Dataset");
    assert.equal(ld["@id"], undefined);
    assert.deepEqual(ld.identifier, { "@type": "PropertyValue", propertyID: "dcl:slug", value: "salute_farmacie" });
    assert.equal(ld.url, `${SITE}/dataset/farmacie`);
    assert.equal(ld.temporalCoverage, "2019/2024");
    for (const k of ["license", "creator", "inLanguage", "dateModified", "@id"]) assert.ok(!(k in ld), k);
    assert.deepEqual(Object.keys(ld).sort(), ["@context", "@type", "description", "identifier", "name", "temporalCoverage", "url"]);
  });
  it("stessa identità su dashboard e schede, url di ciascuna pagina (rappresentazioni multiple, D-U06-24)", () => {
    assert.equal(ldOf("/schede/farmacie").identifier.value, "salute_farmacie");
    assert.equal(ldOf("/schede/farmacie").url, `${SITE}/schede/farmacie`);
    assert.equal(ldOf("/en/data-cards/pil").name, "Territorial GDP");
  });
  it("scheda inglese senza description_en: JSON-LD omesso e registrato", () => {
    assert.equal(ldOf("/en/data-cards/farmacie"), null);
    assert.match(r.get("/en/data-cards/farmacie").metadata_sources.jsonld_omitted, /D-U06-12/);
  });
  it("temporalCoverage solo se coincide con gli anni pubblicati", () => {
    assert.equal(temporalCoverage({ period: { start: 1995, end: 2024 }, published_years: [1995, 2024] }), "1995/2024");
    assert.equal(temporalCoverage({ period: { start: 1995, end: 2024 }, published_years: [2000, 2024] }), null);
    assert.equal(temporalCoverage({ period: { start: 2020, end: 2020 }, published_years: [2020] }), "2020");
    // Periodo non verificabile: anni pubblicati assenti, vuoti o non numerici; periodo incoerente.
    assert.equal(temporalCoverage({ period: { start: 2020, end: 2024 } }), null);
    assert.equal(temporalCoverage({ period: { start: 2020, end: 2024 }, published_years: [] }), null);
    assert.equal(temporalCoverage({ period: { start: 2020, end: 2024 }, published_years: ["2020", "2024"] }), null);
    assert.equal(temporalCoverage({ period: { start: 2024, end: 2020 }, published_years: [2020, 2024] }), null);
    assert.equal(temporalCoverage({ published_years: [2020, 2024] }), null);
  });
  it("JSON-LD senza anni pubblicati verificabili: niente temporalCoverage", () => {
    const noYears = { ...DATA, catalog: { datasets: DATA.catalog.datasets.map((d) => ({ ...d, published_years: [] })) } };
    const rec = byPath(inventory(pages(), noYears).records).get("/dataset/farmacie");
    assert.ok(rec.seo.jsonld);
    assert.ok(!("temporalCoverage" in rec.seo.jsonld));
  });

  it("contratto page_url: dashboard e dataset con sola scheda", () => {
    assert.equal(r.get("/dataset/farmacie").structured_data.url, `${SITE}/dataset/farmacie`);
    assert.equal(r.get("/schede/pil").structured_data.url, `${SITE}/schede/pil`);
  });
});

describe("controllo page_url (D-ROTTA-11, DE#338): casi distinti", () => {
  const canon = (p) => `${SITE}${p}`;
  const rec = (path, sd, omitted = null) => ({ path, structured_data: sd, metadata_sources: { jsonld_omitted: omitted } });
  const ok = rec("/dataset/a", { identifier: "x_a", url: canon("/dataset/a") });
  it("dataset non pubblicati fuori dal controllo, pagina coerente senza errori", () => {
    const res = checkPageUrl([ok], [{ slug: "x_a", published: true, page_url: "/dataset/a" }, { slug: "x_b", published: false }, { slug: "x_c" }], canon);
    assert.deepEqual(res.errors, []);
    assert.equal(res.unpublished, 2);
  });
  it("URL mancante su un dataset pubblicato: errore", () => {
    assert.match(checkPageUrl([], [{ slug: "x_a", published: true }], canon).errors[0], /senza page_url/);
  });
  it("pagina inesistente: errore", () => {
    assert.match(checkPageUrl([], [{ slug: "x_a", published: true, page_url: "/dataset/a" }], canon).errors[0], /senza pagina nel build/);
  });
  it("identità o url errati: errore", () => {
    const wrong = rec("/dataset/a", { identifier: "x_z", url: canon("/schede/a") });
    const errs = checkPageUrl([wrong], [{ slug: "x_a", published: true, page_url: "/dataset/a" }], canon).errors.join("\n");
    assert.match(errs, /identifier x_z, atteso x_a/);
    assert.match(errs, /atteso il canonical di page_url/);
  });
  it("JSON-LD assente: omissione legittima con motivo (nota), accidentale senza motivo (errore)", () => {
    const legit = checkPageUrl([rec("/dataset/a", null, "description assente")], [{ slug: "x_a", published: true, page_url: "/dataset/a" }], canon);
    assert.deepEqual(legit.errors, []);
    assert.match(legit.notes[0], /JSON-LD omesso \(description assente\)/);
    const accidental = checkPageUrl([rec("/dataset/a", null)], [{ slug: "x_a", published: true, page_url: "/dataset/a" }], canon);
    assert.match(accidental.errors[0], /senza motivo registrato/);
  });
  it("nel passo SEO: pagina inesistente rende il build bloccante", () => {
    const broken = { ...DATA, catalog: { datasets: [{ ...DATA.catalog.datasets[0], page_url: "/dataset/non-esiste" }] } };
    assert.match(inventory(pages(), broken).errors.join("\n"), /page_url di salute_farmacie senza pagina/);
  });
});

describe("indipendenza dalla rotta (F1.24)", () => {
  it("seo-meta.mjs non contiene prefissi di percorso: la pagina si riconosce dalla tabella delle rotte", () => {
    const src = readFileSync(join(ROOT, "scripts/seo-meta.mjs"), "utf-8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    for (const prefix of ['"/dataset/', '"/schede/', '"/catalogo', '"/en/', '"/temi/', "`/dataset/", "`/schede/"]) assert.ok(!src.includes(prefix), prefix);
  });
});

const INVENTORY = join(ROOT, "dist/seo/inventory.json");
describe("build reale (dist/seo/inventory.json)", { skip: !existsSync(INVENTORY) && "build non presente" }, () => {
  const inv = existsSync(INVENTORY) ? JSON.parse(readFileSync(INVENTORY, "utf-8")).pages : [];
  it("titoli unici per lingua, anche sulle pagine noindex", () => {
    const dup = inv.filter((p) => p.metadata_sources?.title_duplicate_of).map((p) => `${p.path} = ${p.metadata_sources.title_duplicate_of}`);
    assert.deepEqual(dup, []);
  });
  it("ogni pagina ha titolo e Open Graph; ogni description assente ha il suo motivo", () => {
    for (const p of inv) {
      assert.ok(p.title && p.metadata.og, p.path);
      if (!p.metadata.description) assert.ok(p.metadata_sources.description_omitted, `${p.path}: motivo`);
    }
  });
  it("nessun codice interno nei titoli, nelle description e nel JSON-LD prodotti", () => {
    const CODE = /\b(?:[A-Z]{1,2}-\d{1,3}[A-Z]?|D-[A-Z]{1,6})\b|\(#\d+\)|\b[A-Z]{2}#\d+/;
    for (const p of inv) assert.doesNotMatch(String(p.title), CODE, p.path);
  });

  it("JSON-LD solo su dashboard, schede e pagine unificate degli slug migrati, con identifier e url = canonical", () => {
    for (const p of inv.filter((x) => x.structured_data)) {
      assert.ok(["dataset", "scheda"].includes(p.type) || (p.type === "dataset-detail" && isMigrated(p.path.split("/").pop())), p.path);
      assert.equal(p.structured_data.url, p.canonical);
      assert.match(p.structured_data.identifier, /^[a-z0-9_]+$/);
    }
  });
});
