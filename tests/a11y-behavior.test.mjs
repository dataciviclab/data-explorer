/**
 * Test comportamentali (DOM reale di jsdom, già presente come dipendenza di
 * Observable Framework) per i residui a11y U-03: A12 «Torna su», A13 «Mostra
 * altri», B11 ricerca globale, G-ANAC nome accessibile dei grafici Plot.
 * Verificano focus, stato ARIA e annunci, non solo la presenza del markup.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import * as Plot from "@observablehq/plot";
import { JSDOM } from "jsdom";
import { shellScript, searchField } from "../scripts/shell.mjs";
import { renderCatalogPage } from "../src/import/pages/catalog.js";

const scriptBody = (locale) => shellScript(locale).replace(/^<script>/, "").replace(/<\/script>$/, "");

const SEARCH_DATA = JSON.stringify([
  ["projects", "Appalti pubblici", "Analisi ANAC", "/progetti/appalti", "appalti pubblici anac"],
  ["datasets", "Bandi ANAC", "anac-bandi-gara", "/dataset/anac-bandi-gara", "bandi anac gara"],
  ["datasets", "Interrogabili", "appalti-pubblici", "/schede/appalti", "interrogabili appalti anac"],
  ["pages", "Metodo", "Come lavoriamo", "/metodo/", "metodo anac"],
]);

/**
 * Pagina minima con la shell: header con il pulsante e il pannello di ricerca,
 * campo di ricerca della home, contenuto principale e footer con «Torna su».
 */
function shellPage({ locale = "it", template = true, main = "", reducedMotion = false } = {}) {
  const content = template
    ? `<div id="dcl-main-content" class="dcl-page"><h1>Titolo</h1><a href="#x" id="first-link">Primo link</a>${main}</div>`
    : `<h1>Titolo</h1><a href="#x" id="first-link">Primo link</a>${main}`;
  const html = `<!DOCTYPE html><html lang="${locale}"><body>
<header class="dcl-shell"><button type="button" data-dcl-search-toggle aria-expanded="false" aria-controls="dcl-search-panel">Cerca</button>
<div class="dcl-search-panel" id="dcl-search-panel" hidden><div class="dcl-search" data-dcl-search>${searchField({ closable: true, locale })}</div></div></header>
<main id="observablehq-main"><div class="dcl-search is-compact" data-dcl-search id="hero">${searchField({ closable: false, locale })}</div>${content}</main>
<footer class="dcl-footer"><button type="button" class="dcl-foot-top" data-dcl-top>Torna su</button></footer>
<script type="application/json" id="dcl-search-data">${SEARCH_DATA}</script></body></html>`;
  const dom = new JSDOM(html, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  const calls = { scroll: [] };
  w.scrollTo = (o) => calls.scroll.push(o);
  w.matchMedia = (qs) => ({ matches: reducedMotion && /prefers-reduced-motion: reduce/.test(qs), addEventListener() {} });
  // Timer controllabili: il debounce della ricerca si verifica senza attese reali.
  const timers = new Map();
  let seq = 0;
  w.setTimeout = (fn, ms) => { timers.set(++seq, { fn, ms }); return seq; };
  w.clearTimeout = (id) => timers.delete(id);
  const flush = () => { for (const [id, t] of [...timers]) { timers.delete(id); t.fn(); } };
  w.eval(scriptBody(locale));
  return { w, doc: w.document, calls, timers, flush };
}

const type = (w, input, value) => { input.value = value; input.dispatchEvent(new w.Event("input", { bubbles: true })); };
const key = (w, k) => w.document.dispatchEvent(new w.KeyboardEvent("keydown", { key: k, bubbles: true }));
const tick = (w) => new Promise((r) => w.requestAnimationFrame(() => setTimeout(r, 0)));

describe("A12: «Torna su» porta il focus al titolo della pagina", () => {
  it("il focus va all'h1 (non all'intero contenitore), che perde tabindex e marcatore quando esce", () => {
    const { w, doc, calls } = shellPage();
    const top = doc.querySelector("[data-dcl-top]");
    top.focus();
    top.click();
    const h1 = doc.querySelector("#dcl-main-content h1");
    assert.equal(doc.activeElement, h1, "solo il titolo, non il contenitore con tutta la pagina");
    assert.equal(h1.getAttribute("tabindex"), "-1");
    assert.equal(h1.hasAttribute("data-dcl-focus-target"), true);
    assert.equal(doc.getElementById("dcl-main-content").hasAttribute("tabindex"), false, "il contenitore non diventa focalizzabile");
    assert.equal(JSON.stringify(calls.scroll), JSON.stringify([{ top: 0, left: 0, behavior: "smooth" }]));
    doc.getElementById("first-link").focus();
    assert.equal(h1.hasAttribute("tabindex"), false, "nessun tabindex residuo sul titolo");
    assert.equal(h1.hasAttribute("data-dcl-focus-target"), false);
    assert.equal(w.document.activeElement.id, "first-link");
  });
  it("sulle pagine non trasposte va all'h1 e lascia intatta l'ancora della shell", () => {
    const { doc } = shellPage({ template: false });
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement.tagName, "H1");
    const anchor = doc.getElementById("dcl-main-content");
    assert.equal(anchor.tagName, "SPAN");
    assert.equal(anchor.getAttribute("tabindex"), "-1", "l'ancora della shell resta la destinazione dello skip link");
  });
  it("senza h1 ripiega sull'ancora del contenuto", () => {
    const { doc } = shellPage();
    doc.querySelector("#dcl-main-content h1").remove();
    doc.querySelector("[data-dcl-top]").click();
    const anchor = doc.getElementById("dcl-main-content");
    assert.equal(doc.activeElement, anchor);
    doc.getElementById("first-link").focus();
    assert.equal(anchor.hasAttribute("tabindex"), false);
  });
  it("un h1 con tabindex d'autore non viene alterato", () => {
    const { doc } = shellPage();
    const h1 = doc.querySelector("#dcl-main-content h1");
    h1.setAttribute("tabindex", "0");
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement, h1);
    doc.getElementById("first-link").focus();
    assert.equal(h1.getAttribute("tabindex"), "0");
    assert.equal(h1.hasAttribute("data-dcl-focus-target"), false);
  });
  it("rispetta prefers-reduced-motion", () => {
    const { doc, calls } = shellPage({ reducedMotion: true });
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(calls.scroll[0].behavior, "auto");
  });
  it("il CSS toglie l'anello di focus solo dalle destinazioni non interattive", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf8");
    assert.match(css, /#dcl-main-content:focus,\s*\[data-dcl-focus-target\]:focus \{\s*outline: none;\s*\}/);
  });
});

describe("B11: ricerca globale con annunci brevi e gruppi riconoscibili", () => {
  it("il contenitore dei risultati non è più una live region; c'è una regione di stato per istanza", () => {
    const { doc } = shellPage();
    for (const root of doc.querySelectorAll("[data-dcl-search]")) {
      assert.equal(root.querySelector(".dcl-search-results").hasAttribute("aria-live"), false);
      assert.equal(root.querySelector("[data-dcl-search-status]").getAttribute("role"), "status");
    }
  });
  it("un solo riepilogo dopo la pausa di digitazione, non la rilettura dei risultati", () => {
    const { w, doc, timers, flush } = shellPage();
    const hero = doc.getElementById("hero");
    const input = hero.querySelector("input");
    const st = hero.querySelector("[data-dcl-search-status]");
    for (const v of ["an", "ana", "anac"]) type(w, input, v);
    assert.equal(st.textContent, "", "nessun annuncio durante la digitazione");
    assert.equal(timers.size, 1, "un solo annuncio pendente (debounce)");
    assert.equal([...timers.values()][0].ms, 400);
    flush();
    assert.equal(st.textContent, "Risultati trovati: 4 (progetti 1, dataset 2, pagine 1)");
    type(w, input, "anac ");
    flush();
    assert.equal(st.textContent, "Risultati trovati: 4 (progetti 1, dataset 2, pagine 1)", "stesso riepilogo: nessuna riscrittura");
    type(w, input, "zzz");
    flush();
    assert.equal(st.textContent, "Nessun risultato trovato per «zzz»");
  });
  it("gruppi role=group associati al titolo e nomi con parti separate", () => {
    const { w, doc } = shellPage();
    const hero = doc.getElementById("hero");
    type(w, hero.querySelector("input"), "anac");
    const groups = hero.querySelectorAll(".dcl-sr-group");
    assert.equal(groups.length, 3);
    for (const g of groups) {
      assert.equal(g.getAttribute("role"), "group");
      const title = doc.getElementById(g.getAttribute("aria-labelledby"));
      assert.ok(title && g.contains(title) && title.classList.contains("dcl-sr-title"));
    }
    const link = hero.querySelector('.dcl-sr-item[href="/schede/appalti"]');
    assert.equal(link.textContent.replace(/\s+/g, " ").trim(), "Interrogabili, appalti-pubblici");
    const page = hero.querySelector('.dcl-sr-item[href="/metodo/"]');
    assert.equal(page.textContent.trim(), "Metodo, Come lavoriamo, /metodo/");
  });
  it("istanze home e pannello indipendenti, con id univoci", () => {
    const { w, doc } = shellPage();
    const [panel, hero] = [doc.querySelector("#dcl-search-panel [data-dcl-search]"), doc.getElementById("hero")];
    type(w, panel.querySelector("input"), "anac");
    type(w, hero.querySelector("input"), "anac");
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length, "nessun id duplicato");
    for (const root of [panel, hero]) {
      for (const g of root.querySelectorAll(".dcl-sr-group")) assert.ok(root.contains(doc.getElementById(g.getAttribute("aria-labelledby"))));
    }
  });
  it("svuotare o chiudere la ricerca annulla l'annuncio pendente; l'altra istanza non ne risente", () => {
    const { w, doc, timers, flush } = shellPage();
    const btn = doc.querySelector("[data-dcl-search-toggle]");
    btn.click();
    const panel = doc.querySelector("#dcl-search-panel [data-dcl-search]");
    const hero = doc.getElementById("hero");
    assert.equal(doc.activeElement, panel.querySelector("input"));
    type(w, panel.querySelector("input"), "anac");
    type(w, hero.querySelector("input"), "metodo");
    assert.equal(timers.size, 2);
    key(w, "Escape");
    assert.equal(btn.getAttribute("aria-expanded"), "false");
    assert.equal(doc.activeElement, btn, "Escape riporta il focus al pulsante (B5 invariato)");
    flush();
    assert.equal(panel.querySelector("[data-dcl-search-status]").textContent, "", "nessun annuncio obsoleto dopo la chiusura");
    assert.match(hero.querySelector("[data-dcl-search-status]").textContent, /^Risultati trovati: 1/);
    type(w, hero.querySelector("input"), "anac");
    type(w, hero.querySelector("input"), "");
    assert.equal(timers.size, 0, "svuotare annulla l'annuncio pendente");
    assert.equal(hero.querySelector("[data-dcl-search-status]").textContent, "");
  });
  it("il pulsante Chiudi annulla l'annuncio pendente e riporta il focus", () => {
    const { w, doc, flush } = shellPage();
    const btn = doc.querySelector("[data-dcl-search-toggle]");
    btn.click();
    const panel = doc.querySelector("#dcl-search-panel [data-dcl-search]");
    type(w, panel.querySelector("input"), "anac");
    panel.querySelector("[data-dcl-search-close]").click();
    flush();
    assert.equal(panel.querySelector("[data-dcl-search-status]").textContent, "");
    assert.equal(doc.activeElement, btn);
  });
  it("in inglese riepilogo e titoli dei gruppi sono in inglese", () => {
    const { w, doc, flush } = shellPage({ locale: "en" });
    const hero = doc.getElementById("hero");
    type(w, hero.querySelector("input"), "anac");
    flush();
    assert.equal(hero.querySelector("[data-dcl-search-status]").textContent, "Results found: 4 (projects 1, datasets 2, pages 1)");
    assert.match(hero.querySelector(".dcl-sr-title").textContent, /^Projects & analyses/);
  });
});

/** Grafico Plot reale (0.6.19) reso nel documento jsdom. */
const plotFigure = (doc, options) => Plot.plot({ document: doc, width: 400, height: 200, ...options });
const DATA = [{ anno: 2020, lotti: 10 }, { anno: 2021, lotti: 30 }, { anno: 2022, lotti: 20 }];

describe("G-ANAC livello 1: nome accessibile dei grafici Plot, senza cambiare ruoli", () => {
  const roles = (svg) => [...svg.querySelectorAll("[role]")].map((e) => `${e.tagName}:${e.getAttribute("role")}`);
  it("grafico con titolo e tooltip: nome dal titolo, descrizione dal sottotitolo, nessun role=img", async () => {
    const { w, doc } = shellPage();
    const fig = plotFigure(doc, { title: "Bandi di gara ANAC — lotti per anno", subtitle: "Fonte: ANAC", marks: [Plot.lineY(DATA, { x: "anno", y: "lotti", tip: true }), Plot.dot(DATA, { x: "anno", y: "lotti" })] });
    doc.getElementById("dcl-main-content").append(fig);
    await tick(w);
    const svg = fig.querySelector(":scope > svg");
    assert.equal(svg.hasAttribute("role"), false, "la patch non assegna ruoli allo svg");
    const h2 = fig.querySelector(":scope > h2");
    assert.equal(svg.getAttribute("aria-labelledby"), h2.id);
    assert.equal(doc.getElementById(svg.getAttribute("aria-describedby")).textContent, "Fonte: ANAC");
    // axe aria-prohibited-attr: i g con aria-label hanno sempre un ruolo (plotGroups).
    assert.equal(svg.querySelectorAll("g[aria-label]:not([role])").length, 0);
    assert.ok(svg.querySelectorAll('g[role="group"]').length > 0, "i discendenti semantici restano come nella baseline");
  });
  it("non sovrascrive nomi, descrizioni, id e ruoli già presenti; nessuna duplicazione ai passaggi successivi", async () => {
    const { w, doc } = shellPage({
      main: '<figure class="plot-d6a7b5-figure"><h2>Mappa</h2><svg class="plot-d6a7b5" role="group" aria-label="Mappa"><g role="button" tabindex="0" aria-label="Lazio"></g></svg></figure>',
    });
    const fig = plotFigure(doc, { title: "Titolo", ariaLabel: "Nome d'autore", ariaDescription: "Descrizione d'autore", marks: [Plot.barY(DATA, { x: "anno", y: "lotti" })] });
    fig.querySelector("h2").id = "titolo-esistente";
    doc.getElementById("dcl-main-content").append(fig);
    await tick(w);
    const svg = fig.querySelector(":scope > svg");
    assert.equal(svg.getAttribute("aria-label"), "Nome d'autore");
    assert.equal(svg.getAttribute("aria-description"), "Descrizione d'autore");
    assert.equal(svg.hasAttribute("aria-labelledby"), false);
    assert.equal(svg.hasAttribute("role"), false);
    assert.equal(fig.querySelector("h2").id, "titolo-esistente");
    const map = doc.querySelector('svg[aria-label="Mappa"]');
    assert.equal(map.getAttribute("role"), "group");
    assert.equal(map.hasAttribute("aria-labelledby"), false);
    assert.deepEqual(roles(map), ["g:button"]);
    doc.getElementById("dcl-main-content").append(doc.createElement("p"));
    await tick(w);
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
  });
  it("con etichette di testo e tooltip <title> aggiunge solo il nome: ruoli e discendenti invariati", async () => {
    const { w, doc } = shellPage();
    const opts = { title: "Con etichette", marks: [Plot.barY(DATA, { x: "anno", y: "lotti", title: (d) => `${d.anno}: ${d.lotti}` }), Plot.text(DATA, { x: "anno", y: "lotti", text: "lotti" })] };
    const fig = plotFigure(doc, opts);
    // Baseline: stessa figura elaborata dalla sola plotGroups (comportamento prima della patch).
    const base = plotFigure(doc, opts);
    base.querySelectorAll("svg g[aria-label]:not([role])").forEach((g) => g.setAttribute("role", "group"));
    doc.getElementById("dcl-main-content").append(fig);
    await tick(w);
    const svg = fig.querySelector(":scope > svg");
    assert.equal(svg.getAttribute("aria-labelledby"), fig.querySelector("h2").id);
    assert.equal(svg.hasAttribute("role"), false);
    assert.deepEqual(roles(svg), roles(base.querySelector(":scope > svg")));
    assert.equal(svg.querySelectorAll("title").length, base.querySelectorAll("svg title").length);
  });
  it("titolo aggiunto in un aggiornamento successivo: lo svg resta riprocessabile e viene nominato una sola volta", async () => {
    const { w, doc } = shellPage();
    const fig = plotFigure(doc, { caption: "Didascalia", marks: [Plot.lineY(DATA, { x: "anno", y: "lotti" })] });
    doc.getElementById("dcl-main-content").append(fig);
    await tick(w);
    const svg = fig.querySelector(":scope > svg");
    assert.equal(svg.hasAttribute("aria-labelledby"), false, "senza titolo nessun nome");
    assert.equal(svg.hasAttribute("data-dcl-plot"), false, "senza titolo lo svg non viene marcato");
    // Secondo aggiornamento DOM: arriva il titolo (con un id già assegnato dall'autore).
    const h2 = doc.createElement("h2");
    h2.id = "titolo-tardivo";
    h2.textContent = "Titolo arrivato dopo";
    fig.prepend(h2);
    await tick(w);
    assert.equal(svg.getAttribute("aria-labelledby"), "titolo-tardivo");
    assert.equal(h2.id, "titolo-tardivo", "id esistente preservato");
    assert.equal(doc.getElementById(svg.getAttribute("aria-describedby")).textContent, "Didascalia");
    // Aggiornamenti ripetuti: nessuna duplicazione di id o attributi.
    const before = svg.getAttribute("aria-describedby");
    doc.getElementById("dcl-main-content").append(doc.createElement("p"));
    await tick(w);
    assert.equal(svg.getAttribute("aria-labelledby"), "titolo-tardivo");
    assert.equal(svg.getAttribute("aria-describedby"), before);
    const ids = [...doc.querySelectorAll("[id]")].map((e) => e.id);
    assert.equal(new Set(ids).size, ids.length);
  });
  it("esclude svg non Plot e legende", async () => {
    const { w, doc } = shellPage({
      main: '<figure class="altro-figure"><h2>Non Plot</h2><svg class="altro"><g aria-label="serie"></g></svg></figure>',
    });
    const legend = plotFigure(doc, { title: "Con legenda", color: { type: "ordinal", legend: true }, marks: [Plot.dot(DATA, { x: "anno", y: "lotti", fill: "anno" })] });
    legend.insertAdjacentHTML("afterbegin", '<svg class="plot-d6a7b5-ramp"><g aria-label="ramp"></g></svg>');
    doc.getElementById("dcl-main-content").append(legend);
    await tick(w);
    const other = doc.querySelector("svg.altro");
    assert.equal(other.hasAttribute("aria-labelledby"), false);
    assert.equal(other.querySelector("g").getAttribute("role"), "group", "svg non Plot: comportamento di prima");
    const main = legend.querySelector(":scope > svg:last-of-type");
    assert.equal(main.getAttribute("aria-labelledby"), legend.querySelector("h2").id);
    for (const s of legend.querySelectorAll("svg")) if (s !== main) assert.equal(s.hasAttribute("aria-labelledby"), false, "la legenda non riceve il nome del grafico");
    assert.equal(doc.querySelectorAll('svg[role="img"]').length, 0);
  });
});

describe("A12: pagine non trasposte con l'h1 del contenuto nascosto", () => {
  it("il focus va al titolo visibile della cornice, non all'h1 nascosto né al pulsante", () => {
    // NVDA e tastiera, 14/12: su /dataset/… l'h1 del main è display:none e il titolo visibile è nella cornice.
    const { doc } = shellPage({ template: false });
    const hidden = doc.querySelector("#observablehq-main h1");
    hidden.style.display = "none";
    doc.querySelector("main").insertAdjacentHTML("beforebegin", '<div class="dcl-frame-head"><h1 class="dcl-h1">Titolo della cornice</h1></div>');
    doc.querySelector("[data-dcl-top]").click();
    const visible = doc.querySelector(".dcl-frame-head h1");
    assert.equal(doc.activeElement, visible);
    assert.equal(hidden.hasAttribute("tabindex"), false);
    doc.getElementById("first-link").focus();
    assert.equal(visible.hasAttribute("tabindex"), false);
  });
  it("se l'unico h1 è nascosto ripiega sull'ancora", () => {
    const { doc } = shellPage({ template: false });
    doc.querySelector("#observablehq-main h1").style.display = "none";
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement, doc.getElementById("dcl-main-content"));
  });
});

describe("A12: candidati non utilizzabili e focus rifiutato", () => {
  it("salta i titoli nell'header, invisibili, inerti o esclusi dall'albero accessibile", () => {
    const { doc } = shellPage();
    doc.querySelector("header").insertAdjacentHTML("afterbegin", '<h1 id="header-title">Header</h1>');
    const title = doc.querySelector("main h1");
    title.insertAdjacentHTML("beforebegin", [
      '<h1 id="invisible" style="visibility:hidden">Invisibile</h1>',
      '<div style="opacity:0"><h1 id="transparent">Trasparente</h1></div>',
      '<div inert><h1 id="inert">Inerte</h1></div>',
      '<div aria-hidden="true"><h1 id="hidden-ax">Nascosto</h1></div>',
    ].join(""));
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement, title);
    assert.equal(doc.querySelectorAll("#header-title[tabindex], #invisible[tabindex], #transparent[tabindex], #inert[tabindex], #hidden-ax[tabindex]").length, 0);
  });
  it("pulisce subito il candidato rifiutato e prova il titolo successivo", () => {
    const { doc } = shellPage();
    const first = doc.querySelector("main h1");
    first.insertAdjacentHTML("afterend", '<h1 id="second-title">Secondo titolo</h1>');
    first.focus = () => {};
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement.id, "second-title");
    assert.equal(first.hasAttribute("tabindex"), false);
    assert.equal(first.hasAttribute("data-dcl-focus-target"), false);
  });
  it("ripiega sull'ancora se nessun titolo prende il focus e conserva gli attributi esistenti", () => {
    const { doc } = shellPage();
    const title = doc.querySelector("main h1");
    title.setAttribute("tabindex", "0");
    title.setAttribute("data-dcl-focus-target", "autore");
    title.focus = () => {};
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement.id, "dcl-main-content");
    assert.equal(title.getAttribute("tabindex"), "0");
    assert.equal(title.getAttribute("data-dcl-focus-target"), "autore");
  });
  it("conserva un marcatore preesistente dopo il blur anche se il tabindex era temporaneo", () => {
    const { doc } = shellPage();
    const title = doc.querySelector("main h1");
    title.setAttribute("data-dcl-focus-target", "autore");
    doc.querySelector("[data-dcl-top]").click();
    assert.equal(doc.activeElement, title);
    doc.getElementById("first-link").focus();
    assert.equal(title.hasAttribute("tabindex"), false);
    assert.equal(title.getAttribute("data-dcl-focus-target"), "autore");
  });
});

describe("A13: «Mostra altri» sposta il focus sulla prima voce nuova e annuncia il totale", () => {
  const catalogHtml = () => {
    // La pagina è generata dal template condiviso IT/EN (page loader, U-05 lotto 3).
    const md = renderCatalogPage("it");
    return md.slice(md.indexOf('<div id="dcl-main-content"'), md.indexOf("```js"));
  };
  const dataset = (i) => ({
    slug: `ds-${String(i).padStart(2, "0")}`,
    name: `Dataset ${String(i).padStart(2, "0")}`,
    theme: i % 2 ? "ambiente" : "sanita",
    theme_name: i % 2 ? "Ambiente" : "Sanità",
    published: i % 3 !== 0,
    // Una voce su tre non ha né pagina né scheda: nessun link nel titolo.
    has_page: i % 3 !== 1,
    page_url: i % 3 === 1 ? null : `/dataset/ds-${i}`,
    period: { start: 2010, end: 2020 + (i % 5) },
    source_id: "src",
    columns: [],
  });
  async function catalogPage(n = 60) {
    const dom = new JSDOM(`<!DOCTYPE html><html lang="it"><body><main id="observablehq-main">${catalogHtml()}</main></body></html>`, { pretendToBeVisual: true });
    const prev = globalThis.document;
    globalThis.document = dom.window.document;
    const { mountCatalog } = await import("../src/import/explorer.js");
    const catalog = { updated_at: "2026-12-01", total: n, published: n, datasets: Array.from({ length: n }, (_, i) => dataset(i + 1)) };
    mountCatalog({ catalog, themes: [{ slug: "ambiente", name: "Ambiente" }, { slug: "sanita", name: "Sanità" }] });
    return { w: dom.window, doc: dom.window.document, restore: () => { globalThis.document = prev; } };
  }

  it("vista griglia: focus sul titolo della 25ª voce, poi sull'ultimo gruppo (<24); il pulsante sparisce", async () => {
    const { doc, restore } = await catalogPage(60);
    try {
      const more = doc.getElementById("dcl-cat-more");
      const status = doc.getElementById("dcl-cat-status");
      assert.equal(status.getAttribute("role"), "status");
      assert.equal(status.textContent, "");
      more.focus();
      more.click();
      const cards = doc.querySelectorAll(".dcl-cat-card");
      assert.equal(cards.length, 48);
      assert.equal(doc.activeElement, cards[24].querySelector(".dcl-card-title"));
      assert.equal(status.textContent, "Mostrati 48 di 60 dataset");
      assert.equal(more.textContent, "Mostra altri 12");
      more.click();
      const all = doc.querySelectorAll(".dcl-cat-card");
      assert.equal(all.length, 60);
      assert.equal(doc.activeElement, all[48].querySelector(".dcl-card-title"), "attivazioni consecutive: prima voce del nuovo gruppo");
      assert.equal(status.textContent, "Mostrati 60 di 60 dataset");
      assert.equal(more.hidden, true);
    } finally { restore(); }
  });
  it("le voci senza link ricevono il focus sul titolo, che perde il tabindex all'uscita", async () => {
    const { doc, restore } = await catalogPage(60);
    try {
      doc.getElementById("dcl-cat-sort").value = "name";
      doc.getElementById("dcl-cat-sort").dispatchEvent(new doc.defaultView.Event("change"));
      doc.getElementById("dcl-cat-more").click();
      const title = doc.activeElement;
      assert.equal(title.textContent.trim().startsWith("Dataset 25"), true);
      assert.equal(title.querySelector("a"), null, "Dataset 25 non ha pagina né scheda: titolo senza link");
      assert.equal(title.getAttribute("tabindex"), "-1");
      doc.getElementById("dcl-cat-search").focus();
      assert.equal(title.hasAttribute("tabindex"), false);
    } finally { restore(); }
  });
  it("vista tabella: focus sulla prima cella della prima riga nuova", async () => {
    const { doc, restore } = await catalogPage(30);
    try {
      doc.querySelector('[data-view="list"]').click();
      doc.getElementById("dcl-cat-more").click();
      const rows = doc.querySelectorAll("tbody tr");
      assert.equal(rows.length, 30);
      assert.equal(doc.activeElement, rows[24].querySelector("td"));
      assert.equal(doc.getElementById("dcl-cat-status").textContent, "Mostrati 30 di 30 dataset");
    } finally { restore(); }
  });
  it("filtri, ricerca, ordinamento e vista non spostano il focus e svuotano lo stato", async () => {
    const { w, doc, restore } = await catalogPage(60);
    try {
      doc.getElementById("dcl-cat-more").click();
      const status = doc.getElementById("dcl-cat-status");
      const sort = doc.getElementById("dcl-cat-sort");
      sort.focus();
      sort.value = "span";
      sort.dispatchEvent(new w.Event("change"));
      assert.equal(doc.activeElement, sort);
      assert.equal(status.textContent, "");
      const theme = doc.querySelector('[data-theme-filter="ambiente"]');
      theme.focus();
      theme.click();
      assert.equal(doc.activeElement, theme);
      const input = doc.getElementById("dcl-cat-search");
      input.focus();
      input.value = "dataset";
      input.dispatchEvent(new w.Event("input"));
      assert.equal(doc.activeElement, input);
      const view = doc.querySelector('[data-view="list"]');
      view.focus();
      view.click();
      assert.equal(doc.activeElement, view);
      assert.equal(status.textContent, "");
    } finally { restore(); }
  });
});
