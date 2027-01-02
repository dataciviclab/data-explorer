/**
 * U-05 lotto 3, blocco 2.1: pagine tematiche inglesi (D-G).
 * Parità del DOM italiano (B1-FU2 e superfici B2), mountTheme in inglese,
 * cornici e shell, rotte.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { renderItalianStates } from "./i18n-dom-parity.mjs";
import { counterpartHref, resolveRoute, routeById } from "../src/import/i18n/routes.js";
import { renderThemePage } from "../src/import/pages/theme.js";
import { buildFrames } from "../scripts/frames.mjs";
import { breadcrumbItems, languageSwitcher, renderFrameAside, renderShellHeader } from "../scripts/shell.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

describe("parità del DOM italiano (P6, B1-FU2)", () => {
  it("hub, catalogo e pagine tema: HTML identico al riferimento di main", async () => {
    const expected = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/i18n-dom-parity-it.json"), "utf-8"));
    const actual = await renderItalianStates(ROOT);
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
    for (const key of Object.keys(expected)) assert.equal(actual[key], expected[key], key);
  });
});

const THEMES = [
  { slug: "sanita", name: "Sanità", name_en: "Health", description: "Salute", description_en: "Health spending", intro: "Testo italiano.", intro_en: "English intro.", datasets: ["ds-a", "ds-b"] },
  { slug: "giustizia", name: "Giustizia", description: "Tribunali", intro: "Solo italiano.", datasets: [] },
];
const CATALOG = {
  updated_at: "2026-12-01",
  total: 3,
  published: 2,
  datasets: [
    { slug: "a", url_slug: "ds-a", name: "Spesa farmaceutica", name_en: "Pharmaceutical spending", description: "Spesa", theme: "sanita", theme_name: "Sanità", theme_name_en: "Health", published: true, has_page: true, page_url: "/dataset/ds-a", period: { start: 2015, end: 2024 }, source_id: "aifa", columns: [] },
    { slug: "b", url_slug: "ds-b", name: "Posti letto", description: "Letti", theme: "sanita", theme_name: "Sanità", theme_name_en: "Health", published: true, has_card: true, page_url: "/schede/ds-b", period: { start: 2010, end: 2020 }, source_id: "min", columns: [] },
    { slug: "c", url_slug: "ds-c", name: "Flussi", theme: "giustizia", theme_name: "Giustizia", published: false, page_url: null, period: {}, source_id: "", columns: [] },
  ],
};

async function mountEn(theme) {
  const md = renderThemePage("en");
  const body = md.slice(md.indexOf('<div class="dcl-page'), md.indexOf("```js"));
  const dom = new JSDOM(`<!DOCTYPE html><html lang="en"><body>${body}</body></html>`);
  const prev = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    const { mountTheme } = await import("../src/import/explorer.js");
    mountTheme({ theme, catalog: CATALOG, themes: THEMES, locale: "en" });
    return dom.window.document;
  } finally {
    globalThis.document = prev;
  }
}

describe("pagina tematica inglese (mountTheme)", () => {
  it("indicatori, intro e schede in inglese; campi tradotti senza lang", async () => {
    const doc = await mountEn(THEMES[0]);
    assert.equal(doc.querySelector("h2").textContent, "Datasets in this theme");
    assert.deepEqual([...doc.querySelectorAll(".dcl-ind dt")].map((e) => e.textContent), ["Datasets", "Period", "Sources"]);
    const intro = doc.getElementById("dcl-theme-intro");
    assert.equal(intro.textContent, "English intro.");
    assert.equal(intro.hasAttribute("lang"), false);
    const titles = [...doc.querySelectorAll(".dcl-card-title")].map((e) => e.innerHTML);
    assert.match(titles[0], /<a href="\/dataset\/ds-a" hreflang="it">Pharmaceutical spending<\/a>/);
    // Dal blocco 2.2 la scheda ha la pagina inglese: link alla controparte, nome senza traduzione marcato.
    assert.match(titles[1], /<a href="\/en\/data-cards\/ds-b"><span lang="it">Posti letto<\/span><\/a>/);
    const others = doc.getElementById("dcl-theme-others").innerHTML;
    assert.match(others, /href="\/en\/themes\/giustizia"/);
    assert.match(others, /<span class="dcl-topic-name" lang="it">Giustizia<\/span>/);
  });

  it("intro senza traduzione: italiano con lang=\"it\"; tema vuoto con testo inglese e catalogo inglese", async () => {
    const doc = await mountEn(THEMES[1]);
    const intro = doc.getElementById("dcl-theme-intro");
    assert.equal(intro.textContent, "Solo italiano.");
    assert.equal(intro.getAttribute("lang"), "it");
    const empty = doc.querySelector(".dcl-empty");
    assert.equal(empty.querySelector(".dcl-empty-title").textContent, "No published datasets in this theme");
    assert.match(empty.innerHTML, /Browse the complete <a class="dcl-inline-link" href="\/en\/catalog">dataset catalogue<\/a>\./);
  });

  it("template inglese: mount con locale, titolo del tab dal nome inglese", () => {
    const md = renderThemePage("en");
    assert.match(md, /mountTheme\(\{theme, catalog, themes, cards: await schede, locale: "en"\}\);/);
    assert.match(md, /document\.title = theme\.name_en \?\? theme\.name;/);
    assert.ok(existsSync(join(ROOT, "src/en/themes/[slug].md.js")));
  });
});

describe("cornice, shell e rotte (B2.1)", () => {
  const frames = buildFrames({ catalog: { ...CATALOG, datasets: CATALOG.datasets }, themes: THEMES });

  it("cornice inglese per ogni tema, con nome e descrizione inglesi; cornice italiana invariata", () => {
    const en = frames["/en/themes/sanita"];
    assert.equal(en.eyebrow, "Data Explorer · theme");
    assert.equal(en.title, "Health");
    assert.equal(en.lead, "Health spending");
    assert.deepEqual(en.aside.related, [["Explore", "/en/explore"], ["Dataset catalogue", "/en/catalog"]]);
    assert.equal(frames["/en/themes/giustizia"].title, "Giustizia", "senza name_en resta l'italiano");
    assert.deepEqual(frames["/temi/sanita"], { kind: "theme", eyebrow: "Data Explorer · tema", title: "Sanità", lead: "Salute", aside: { related: [["Esplora", "/esplora"], ["Catalogo dataset", "/catalogo"]] } });
  });

  it("etichette della cornice nel dizionario: italiano invariato, inglese tradotto", () => {
    const frame = { aside: { toc: true, metadata: [["Slug", "x", true]], links: [["L", "/x"]], related: [["R", "/y"]] } };
    const it = renderFrameAside(frame);
    for (const s of ['aria-label="Indice della pagina"', "In questa pagina", "Scheda metadati", ">Collegamenti<", ">Approfondimenti collegati<"]) assert.ok(it.includes(s), s);
    const en = renderFrameAside(frame, "en");
    for (const s of ['aria-label="Page contents"', "On this page", ">Metadata<", ">Links<", ">Related content<"]) assert.ok(en.includes(s), s);
  });

  it("rotta dei temi tradotta, selettore nei due sensi, percorso e voce attiva", () => {
    assert.equal(routeById("themes").translated, true);
    assert.equal(routeById("data-card").translated, true, "dal blocco 2.2");
    assert.equal(counterpartHref("/temi/sanita", "en"), "/en/themes/sanita");
    assert.equal(counterpartHref("/en/themes/sanita", "it"), "/temi/sanita");
    assert.match(languageSwitcher("/temi/sanita"), /href="\/en\/themes\/sanita" hreflang="en"/);
    assert.deepEqual(breadcrumbItems("/en/themes/sanita", "Health"), [["Home", "/en/"], ["Explore", "/en/explore"], ["Health", null]]);
    assert.match(renderShellHeader({ path: "/en/themes/sanita", title: "Health" }), /<a class="dcl-nav-link" href="\/en\/explore" aria-current="(page|true)">Explore<\/a>/);
    assert.equal(resolveRoute("/en/themes/sanita").route.id, "themes");
  });
});
