/**
 * FU-U05-LANG-ENTE (D-G): nella scheda inglese il nome della fonte e la
 * licenza restano nella loro lingua effettiva: italiano marcato `lang="it"`,
 * inglese senza marcatura, identificatori tecnici mai marcati (VALUE_LANG).
 * In italiano la lista della provenienza è invariata (stessi testi di LIC/R8).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { html } from "htl";

import { confiniMappa } from "../src/import/geometrie.js";
import { VALUE_LANG, renderDataCardPage } from "../src/import/pages/data-card.js";

function renderProvenance(locale, card) {
  const md = renderDataCardPage(locale);
  const match = md.match(/display\(html`(<ul>\n {2}<li><strong>[\s\S]*?<\/ul>)`\);/);
  assert.ok(match, `lista della provenienza non trovata (${locale})`);
  const dom = new JSDOM("<!DOCTYPE html><body></body>");
  const keys = ["document", "Node", "Element", "HTMLElement", "DocumentFragment", "Text", "NodeList", "HTMLCollection"];
  const prev = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
  for (const k of keys) globalThis[k] = dom.window[k];
  try {
    const build = new Function("html", "card", "geometrie", "confiniMappa", `return html\`${match[1]}\`;`);
    const root = dom.window.document.createElement("div");
    root.append(build(html, card, {}, confiniMappa));
    return root;
  } finally {
    for (const k of keys) globalThis[k] = prev[k];
  }
}

const card = (over = {}) => ({
  slug: "x_italiano",
  marts: [],
  source: "Agenzia delle Entrate",
  source_id: "ade",
  source_url: "https://www.agenziaentrate.gov.it/",
  license: "Licenza della fonte",
  registry_source: "repo",
  links: { pipeline: "", parquet: "", query: "https://example.org/query" },
  ...over,
});

const li = (root, label) => [...root.querySelectorAll("li")].find((x) => x.querySelector("strong")?.textContent === label);

describe("scheda inglese: fonte e licenza nella loro lingua effettiva", () => {
  const norm = (el) => el.textContent.replace(/\s+/g, " ").trim();

  it("fonte italiana con link: nome nel link, marcato lang=it", () => {
    const item = li(renderProvenance("en", card()), "Source");
    const a = item.querySelector("a");
    assert.equal(a.getAttribute("href"), "https://www.agenziaentrate.gov.it/");
    assert.equal(a.querySelector('span[lang="it"]')?.textContent, "Agenzia delle Entrate");
    assert.equal(norm(item), "Source: Agenzia delle Entrate");
  });

  it("fonte in inglese (Eurostat): nessuna marcatura italiana", () => {
    const item = li(renderProvenance("en", card({ slug: "eurostat_crime_nuts3", source: "Eurostat · CRIM_GEN_REG" })), "Source");
    assert.equal(item.querySelector("[lang]"), null);
    assert.equal(norm(item), "Source: Eurostat · CRIM_GEN_REG");
  });

  it("senza nome: identificatore tecnico mai marcato; senza entrambi un trattino", () => {
    let item = li(renderProvenance("en", card({ source: "" })), "Source");
    assert.equal(item.querySelector("[lang]"), null);
    assert.equal(norm(item), "Source: ade");
    item = li(renderProvenance("en", card({ source_url: "", source: "Agenzia delle Entrate" })), "Source");
    assert.equal(item.querySelector("a"), null);
    assert.equal(item.querySelector('span[lang="it"]')?.textContent, "Agenzia delle Entrate");
    item = li(renderProvenance("en", card({ source_url: "", source: "", source_id: "" })), "Source");
    assert.equal(norm(item), "Source: —");
    assert.equal(item.querySelector("[lang]"), null);
  });

  it("licenza italiana marcata; codice di licenza e licenza in inglese non marcati; qualifica inglese fuori", () => {
    let item = li(renderProvenance("en", card()), "Licence");
    assert.equal(item.querySelector('span[lang="it"]')?.textContent, "Licenza della fonte");
    assert.equal(norm(item), "Licence: Licenza della fonte (declared, not verified)");
    item = li(renderProvenance("en", card({ slug: "anac_bandi_gara", license: "CC-BY-SA 4.0" })), "Licence");
    assert.equal(item.querySelector("[lang]"), null);
    assert.equal(norm(item), "Licence: CC-BY-SA 4.0 (declared, not verified)");
    item = li(renderProvenance("en", card({ slug: "eurostat_crime_nuts3", license: "© European Union, 1995–2026, source: Eurostat (Decisione 2011/833/UE)" })), "Licence");
    assert.equal(item.querySelector("[lang]"), null);
    const none = li(renderProvenance("en", card({ license: "" })), "Licence");
    assert.equal(norm(none), "Licence: not declared");
    assert.equal(none.querySelector("[lang]"), null);
  });

  it("VALUE_LANG usa solo lingue note o null (identificatore)", () => {
    for (const [slug, fields] of Object.entries(VALUE_LANG)) {
      for (const [k, v] of Object.entries(fields)) {
        assert.ok(["source", "license"].includes(k), `${slug}.${k}`);
        assert.ok(v === null || v === "en" || v === "it", `${slug}.${k}=${v}`);
      }
    }
  });
});

describe("scheda italiana: provenienza invariata", () => {
  it("nessuna marcatura di lingua su fonte e licenza, testi di LIC/R8", () => {
    const root = renderProvenance("it", card());
    assert.equal(root.querySelector("[lang]"), null);
    assert.equal(li(root, "Fonte").textContent.replace(/\s+/g, " ").trim(), "Fonte: Agenzia delle Entrate");
    assert.equal(li(root, "Licenza").textContent.replace(/\s+/g, " ").trim(), "Licenza: Licenza della fonte (dichiarata, non verificata)");
    assert.equal(li(renderProvenance("it", card({ license: "" })), "Licenza").textContent.replace(/\s+/g, " ").trim(), "Licenza: non dichiarata");
  });
});
