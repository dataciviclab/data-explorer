/**
 * U-05 lotto 3, blocco 2.2: pagine delle schede dataset in inglese (D-G).
 * Parità italiana (Markdown della pagina scheda, DOM dei blocchi, cornici),
 * blocchi e campi editoriali in inglese con il fallback marcato, cornici,
 * percorso, rotte.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { html } from "htl";

import { BLOCKS, render as renderBlocksStates } from "./blocks-dom-parity.mjs";
import { renderDataCardPage } from "../src/import/pages/data-card.js";
import { renderDataCardsIndexPage } from "../src/import/pages/data-cards-index.js";
import { datasetHref } from "../src/import/explorer.js";
import { cardField, cardNotes, cardWarnings, WARNING_TEXT_EN } from "../src/import/data-card.js";
import { counterpartHref, publishedEnglishPaths, resolveDataset, routeById } from "../src/import/i18n/routes.js";
import { buildFrames } from "../scripts/frames.mjs";
import { breadcrumbItems, languageSwitcher, renderFrameAside, renderFrameBand, renderShellHeader } from "../scripts/shell.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/** HTML di ciò che restituisce `fn` (nodi htl o stringhe), in un documento JSDOM. */
const withDocument = (fn) => {
  const dom = new JSDOM("<!DOCTYPE html><body></body>");
  const keys = ["document", "Node", "Element", "HTMLElement", "SVGElement", "DocumentFragment", "Text", "NodeList", "HTMLCollection"];
  const prev = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
  for (const k of keys) globalThis[k] = dom.window[k];
  try {
    const div = dom.window.document.createElement("div");
    const value = fn();
    div.append(...[value].flat().map((v) => (typeof v === "string" ? dom.window.document.createTextNode(v) : v)));
    return div.innerHTML;
  } finally {
    for (const k of keys) globalThis[k] = prev[k];
  }
};

describe("parità italiana della pagina scheda (P6)", () => {
  it("il Markdown italiano è quello pubblicato su main, byte per byte", () => {
    const expected = readFileSync(join(ROOT, "tests/fixtures/data-card-it.md"), "utf-8");
    assert.equal(renderDataCardPage("it"), expected);
  });

  it("blocchi in italiano: HTML identico al riferimento di main (tutti i tipi, con e senza anno, vuoti)", async () => {
    const expected = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/blocks-dom-parity-it.json"), "utf-8"));
    const actual = await renderBlocksStates(ROOT);
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
    for (const key of Object.keys(expected)) assert.equal(actual[key], expected[key], key);
  });
});

describe("pagina scheda inglese", () => {
  const md = renderDataCardPage("en");

  it("testi G3, formati en-GB, percorsi inglesi e nota sulla lingua dei valori (P2)", () => {
    for (const s of [
      'title: "Dataset sheet"', '"Published" : "Incubating"', "· source ${card.source_id}", "<strong>Dataset sheet in preparation.</strong>",
      'label: "Year"', "## Clean dataset columns", "Descriptions are those declared in the dataset's metadata; missing descriptions are not inferred.",
      "<th>Column</th><th>Type</th><th>Role</th><th>Semantic type</th><th>Description</th>", "columns in total (first 20 shown).",
      "## Provenance and data", "<h3>Rows in the clean dataset</h3>", "<h3>Declared period</h3>", "<h3>Last run</h3>",
      "<strong>Data marts used by this sheet</strong>", "<strong>Source</strong>", "<strong>Licence</strong>", '"not declared"',
      "(declared, not verified)", "<strong>Clean Parquet</strong>", '"download not available (licence and path to be verified)"', ">SQL queries — external tool</a>. Sign-in may be required. Select the dataset manually.", "<h2>Limitations</h2>",
      "Data values and column descriptions are shown in their original language.",
      'href="/en/themes/${card.theme}"', '`€${num(value, "en")} m`', 'anno, locale: "en" }',
      'FileAttachment("../../data/cards.json")',
    ]) assert.ok(md.includes(s), s);
    for (const s of ["Scheda in preparazione", "Colonne del dataset", "Provenienza", "Limiti", "strumento esterno", "dato pubblico", "dichiarata, non verificata", "download non disponibile", ">public data</a>", "mln €", '"/temi/'])
      {assert.ok(!md.includes(s), s);}
  });

  it("campi editoriali: inglese se scritto, altrimenti italiano con lang; descrizione Eurostat dichiarata in description_en", () => {
    const anac = { name: "Bandi", name_en: "Tenders", description: "Lotti", description_en: "Lots", source_id: "anac" };
    const entrate = { name: "Entrate", description: "Entrate dello Stato", source_id: "openbdap", intro: "" };
    const crime = { name: "Furti", description: "Police-recorded offences by NUTS 3 region", description_en: "Police-recorded offences by NUTS 3 region", source_id: "eurostat" };
    assert.equal(withDocument(() => cardField(anac, "name", html)), "Tenders");
    assert.equal(withDocument(() => cardField(entrate, "description", html)), '<span lang="it">Entrate dello Stato</span>');
    assert.equal(withDocument(() => cardField(crime, "description", html)), "Police-recorded offences by NUTS 3 region");
    assert.equal(withDocument(() => cardField(crime, "name", html)), '<span lang="it">Furti</span>');
    assert.equal(cardField(entrate, "intro", html), "");
  });

  it("note «Limitations»: notes_en completo, altrimenti italiano marcato", () => {
    assert.equal(withDocument(() => cardNotes({ notes: ["Uno", "Due"], notes_en: ["One", "Two"] }, html)), "<li>One</li><li>Two</li>");
    assert.equal(withDocument(() => cardNotes({ notes: ["Uno"] }, html)), '<li lang="it">Uno</li>');
  });

  it("avvisi: testo inglese per codice; codice sconosciuto o assente → italiano marcato", () => {
    assert.deepEqual(Object.keys(WARNING_TEXT_EN).sort(), ["missing_description", "missing_license", "missing_parquet", "missing_source", "missing_title", "no_blocks"]);
    const card = { source_id: "x", warnings: ["Licenza non dichiarata.", "Nome della fonte non disponibile (source_id: x).", "Avviso nuovo."], warning_codes: ["missing_license", "missing_source", "nuovo"] };
    assert.equal(withDocument(() => cardWarnings(card, html)), 'Licence not declared. Source name not available (source_id: x). <span lang="it">Avviso nuovo.</span>');
    assert.equal(withDocument(() => cardWarnings({ warnings: ["Licenza non dichiarata."] }, html)), '<span lang="it">Licenza non dichiarata.</span>', "snapshot senza warning_codes");
  });
});

describe("blocchi in inglese", async () => {
  const states = await renderBlocksStates(ROOT, { locale: "en" });
  const all = Object.values(states).join("\n");
  const visible = all.replace(/<(\w+)[^>]*\blang="it"[^>]*>[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ");

  it("testi G3 dei blocchi e campi *_en", () => {
    for (const s of ["no data available", "Unsupported block: sconosciuto", "of 2 NUTS 3 regions with data", "· latest available year", "Composition by revenue category", "Year 2022 · ", "<h2>Lots per year</h2>", "<h2>GDP by region</h2>", "Published lots", "<th>Contracting authority</th>", "€3.0bn"])
      {assert.ok(all.includes(s), s);}
  });

  it("campi senza traduzione marcati lang=\"it\"; valori della dimensione italiani per default (P2)", () => {
    assert.ok(all.includes('<h2 lang="it">Furti per regione</h2>'));
    assert.ok(all.includes('<p style="opacity:0.75" lang="it">Quote.</p>'));
    assert.ok(all.includes('<span lang="it">Furti per 100.000 abitanti</span>') || all.includes('<span lang="it">NUTS3</span>'));
    assert.ok(all.includes('<td><span lang="it">ANAS SPA</span></td>'));
    for (const s of ["nessun dato", "Anno 20", "Composizione per", "regioni con dato", "ultimo anno", "Blocco non supportato", "Lotti pubblicati", "Stazione appaltante"])
      {assert.ok(!visible.includes(s), s);}
  });

  it("fallback marcato anche nelle etichette KPI e nei titoli dei messaggi di assenza dati", () => {
    assert.ok(all.includes('<h3>Published lots</h3>'), "etichetta tradotta senza lang");
    assert.ok(all.includes('<h3 lang="it">Importo</h3>'), "etichetta senza traduzione marcata");
    assert.ok(all.includes('<em><span lang="it">Serie corta</span>: no data available.</em>'), "titolo italiano marcato");
    assert.ok(all.includes('<em>Composition: no data available.</em>'), "titolo di riserva inglese senza lang");
    assert.ok(all.includes('<em><span lang="it">Mappa vuota</span>: no data available.</em>'));
  });

  // `dimension_lang` dichiarato sul blocco ranking (U-05 B2.2): valori già inglesi, es. `geo_label_en`.
  const declared = (lang) => BLOCKS.map((b) => (b.type === "ranking" && b.view === "table" ? { ...b, dimension_lang: lang } : b));

  it("dimension_lang: en → celle senza lang in inglese; it → celle marcate come il default", async () => {
    const en = Object.values(await renderBlocksStates(ROOT, { locale: "en" }, declared("en"))).join("\n");
    assert.ok(en.includes("<td>ANAS SPA</td>"));
    assert.ok(!en.includes('<span lang="it">ANAS SPA</span>'));
    const it = Object.values(await renderBlocksStates(ROOT, { locale: "en" }, declared("it"))).join("\n");
    assert.equal(it, all, "«it» dichiarato = default");
  });

  it("dimension_lang nella pagina italiana: DOM identico al riferimento di main", async () => {
    const expected = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/blocks-dom-parity-it.json"), "utf-8"));
    for (const lang of ["it", "en"]) assert.deepEqual(await renderBlocksStates(ROOT, {}, declared(lang)), expected, lang);
  });
});

const CATALOG = {
  updated_at: "2026-12-16T01:58:14Z",
  datasets: [
    { slug: "a", url_slug: "anac-bandi-gara", name: "Bandi di gara", name_en: "Public tenders", description: "Lotti", description_en: "Lots", theme: "appalti", theme_name: "Appalti", theme_name_en: "Procurement", published: true, has_card: true, has_page: true, page_url: "/dataset/anac-bandi-gara", period: { start: 2007, end: 2025 }, source: "ANAC", source_id: "anac", tags: ["appalti", "anac"] },
    { slug: "b", url_slug: "entrate-stato", name: "Entrate dello Stato", name_en: "State revenue", description: "Entrate per titolo", theme: "appalti", theme_name: "Appalti", theme_name_en: "Procurement", published: true, has_card: true, has_page: true, page_url: "/dataset/entrate-stato", period: { start: 2008, end: 2024 }, source_id: "openbdap", tags: [] },
    { slug: "c", url_slug: "eurostat-crime-nuts3", name: "Furti denunciati in Europa", name_en: "Reported thefts in Europe", description: "Police-recorded offences by NUTS 3 region", description_en: "Police-recorded offences by NUTS 3 region", theme: "giustizia", theme_name: "Giustizia", theme_name_en: "Justice", published: true, has_card: true, page_url: "/schede/eurostat-crime-nuts3", period: { start: 2008, end: 2024 }, source_id: "eurostat", tags: [] },
    { slug: "d", url_slug: "solo-it", name: "Solo italiano", description: "Testo", theme: "appalti", theme_name: "Appalti", published: true, has_page: true, page_url: "/dataset/solo-it", period: { start: 2010, end: 2020 }, source_id: "x" },
  ],
};
const frames = buildFrames({ catalog: CATALOG, themes: [] });

describe("cornici delle schede", () => {
  it("scheda inglese: titolo P7, testi G3, link al tema e alla pagina dataset", () => {
    const f = frames["/en/data-cards/anac-bandi-gara"];
    assert.equal(f.title, "Dataset sheet · Public tenders");
    assert.equal(f.lead, "Lots");
    assert.equal(f.badge, "Generated from the catalogue");
    assert.deepEqual(f.notice, { title: "Licence: to be verified", text: "The licence for this dataset is not recorded in the catalogue. Before reusing or redistributing the data, check the terms of use with the original institutional source." });
    assert.deepEqual(f.aside.pending.title, "Downloads and licence");
    assert.deepEqual(f.aside.metadata.map(([k]) => k), ["Slug", "Source", "Coverage", "Status", "Licence", "Updated"]);
    assert.equal(f.aside.metadata[3][1], "Published in Data Explorer");
    assert.equal(f.aside.metadata[4][1], "To be verified");
    assert.deepEqual(f.aside.links, [["Dataset page", "/dataset/anac-bandi-gara", "it"], ["Theme: Procurement", "/en/themes/appalti", "", ""]]);
    assert.equal(f.aside.list.title, "Other datasets in the catalogue");
    assert.deepEqual(f.aside.list.items.map((x) => [x.title, x.titleLang, x.href, x.hreflang]), [["State revenue", "", "/dataset/entrate-stato", "it"], ["Solo italiano", "it", "/dataset/solo-it", "it"]]);
    assert.equal(f.tagsLang, "it");
    assert.equal(f.leadLang, undefined);
  });

  it("descrizione senza traduzione: italiano marcato; dataset migrato senza cornice di scheda, i link portano alla pagina unificata", () => {
    assert.equal(frames["/en/data-cards/entrate-stato"].lead, "Entrate per titolo");
    assert.equal(frames["/en/data-cards/entrate-stato"].leadLang, "it");
    for (const path of ["/schede/eurostat-crime-nuts3", "/en/data-cards/eurostat-crime-nuts3", "/dataset/eurostat-crime-nuts3"]) assert.equal(frames[path], undefined, path);
    assert.deepEqual(resolveDataset(CATALOG.datasets.find((d) => d.url_slug === "eurostat-crime-nuts3"), "en"), { kind: "unified", href: "/en/catalog/eurostat-crime-nuts3", hreflang: "en" });
  });

  it("cornici italiane invariate; indice delle schede in inglese", () => {
    const it = frames["/schede/anac-bandi-gara"];
    assert.equal(it.title, "Scheda · Bandi di gara");
    assert.deepEqual(it.aside.links, [["Pagina del dataset", "/dataset/anac-bandi-gara"], ["Tema: Appalti", "/temi/appalti"]]);
    assert.equal(it.tagsLang, undefined);
    assert.deepEqual(frames["/en/data-cards/"], { kind: "explore", eyebrow: "Data Explorer · dataset sheets", title: "Dataset sheets", lead: "", aside: { related: [["Explore", "/en/explore"], ["Dataset catalogue", "/en/catalog"]] } });
    assert.equal(frames["/schede/"].eyebrow, "Data Explorer · schede dataset");
  });

  it("rendering: lang e hreflang solo dove servono; cornice senza campi di lingua invariata", () => {
    const band = renderFrameBand(frames["/en/data-cards/entrate-stato"]);
    assert.match(band, /<p class="dcl-lead" lang="it">Entrate per titolo<\/p>/);
    const titled = renderFrameBand({ title: "Dataset sheet · Solo", titleParts: [["Dataset sheet · ", ""], ["Solo", "it"]], meta: [{ text: "Appalti", lang: "it" }, "x"] });
    assert.match(titled, /<h1 class="dcl-h1">Dataset sheet · <span lang="it">Solo<\/span><\/h1>/);
    assert.match(titled, /<span class="is-accent"><span lang="it">Appalti<\/span><\/span>/);
    const aside = renderFrameAside(frames["/en/data-cards/anac-bandi-gara"], "en");
    assert.match(aside, /href="\/dataset\/anac-bandi-gara" hreflang="it"><span>Dataset page<\/span>/);
    assert.match(aside, /<span class="dcl-rel-name" lang="it">Solo italiano<\/span>/);
    const plain = { title: "T", lead: "L", meta: ["a", "b"], tags: ["x"], aside: { links: [["L", "/x"]], list: { title: "Altri", items: [{ title: "A", sub: "S", href: "/y" }] } } };
    assert.doesNotMatch(renderFrameBand(plain) + renderFrameAside(plain), /lang=|hreflang=/);
  });
});

describe("rotte, percorso e navigazione delle schede", () => {
  it("indice inglese: name_en, altrimenti italiano marcato; ordine per nome inglese; slug migrati verso la pagina unificata", () => {
    const md = renderDataCardsIndexPage("en");
    assert.ok(md.includes('(a.name_en || a.name).localeCompare((b.name_en || b.name), "en")'));
    const [, prefix, label] = md.match(/<a href="(.*?)\$\{card\.url_slug\}">(.*?)<\/a>/);
    assert.equal(label, '${card.name_en || html`<span lang="it">${card.name}</span>`}');
    const link = (slug) => new Function("card", `return \`${prefix}\${card.url_slug}\``)({ url_slug: slug });
    assert.equal(link("entrate-stato"), "/en/data-cards/entrate-stato");
    assert.equal(link("eurostat-crime-nuts3"), "/en/catalog/eurostat-crime-nuts3");
    assert.equal(link("istat-pil-territoriale"), "/en/catalog/istat-pil-territoriale");
  });

  it("link ai dataset dalle pagine inglesi: scheda → /en/data-cards, dashboard italiana con hreflang", () => {
    assert.equal(datasetHref({ url_slug: "x", has_card: true }, "en"), "/en/data-cards/x");
    assert.equal(datasetHref({ url_slug: "y", has_page: true }, "en"), "/dataset/y");
    assert.equal(datasetHref({ url_slug: "x", has_card: true }), "/schede/x", "italiano invariato");
  });

  it("rotte tradotte, selettore nei due sensi, indice nella sitemap", () => {
    assert.equal(routeById("data-cards").translated, true);
    assert.equal(routeById("data-card").translated, true);
    assert.equal(counterpartHref("/schede/entrate-stato", "en"), "/en/data-cards/entrate-stato");
    assert.equal(counterpartHref("/en/data-cards/entrate-stato", "it"), "/schede/entrate-stato");
    assert.equal(counterpartHref("/schede/", "en"), "/en/data-cards/");
    assert.match(languageSwitcher("/schede/entrate-stato"), /href="\/en\/data-cards\/entrate-stato" hreflang="en"/);
    assert.ok(publishedEnglishPaths().includes("/en/data-cards/"));
  });

  it("percorso P5 e voce Explore attiva", () => {
    assert.deepEqual(breadcrumbItems("/en/data-cards/entrate-stato", "Dataset sheet · State revenue"), [["Home", "/en/"], ["Explore", "/en/explore"], ["Dataset sheets", "/en/data-cards/"], ["Dataset sheet · State revenue", null]]);
    assert.deepEqual(breadcrumbItems("/en/data-cards/", "Dataset sheets"), [["Home", "/en/"], ["Explore", "/en/explore"], ["Dataset sheets", null]]);
    assert.match(renderShellHeader({ path: "/en/data-cards/entrate-stato", title: "Dataset sheet" }), /<a class="dcl-nav-link" href="\/en\/explore" aria-current="(page|true)">Explore<\/a>/);
  });
});
