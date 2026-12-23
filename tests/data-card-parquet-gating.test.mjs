/**
 * LIC/R8 (PP#14, criterio 6 — coerenza, non chiusura): sulle schede dataset
 * la licenza del YAML è qualificata come dichiarata e non verificata, e il
 * Parquet clean non è offerto come download. I testi sono quelli G3 del
 * 18/12/2026. Il test riguarda solo il link al Parquet: gli altri link,
 * compresi eventuali link verso lo storage, restano ammessi.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { html } from "htl";

import { confiniMappa } from "../src/import/geometrie.js";
import { renderDataCardPage } from "../src/import/pages/data-card.js";

const PARQUET = "https://storage.googleapis.com/dataciviclab-clean/x/2025/x_2025_clean.parquet";
const OTHER_GCS = "https://storage.googleapis.com/dataciviclab-clean/x/README.md";

const TEXT = {
  it: {
    declared: "Licenza: CC-BY-SA 4.0 (dichiarata, non verificata)",
    none: "Licenza: non dichiarata",
    unavailable: "Parquet clean: download non disponibile (licenza e percorso da verificare)",
    noPath: "Parquet clean: —",
  },
  en: {
    declared: "Licence: CC-BY-SA 4.0 (declared, not verified)",
    none: "Licence: not declared",
    unavailable: "Clean Parquet: download not available (licence and path to be verified)",
    noPath: "Clean Parquet: —",
  },
};

/** La lista «Provenienza e dati» del Markdown generato, resa con htl in JSDOM. */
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

const baseCard = (over = {}) => ({
  marts: ["mart_x"],
  source: "Fonte",
  source_id: "fonte",
  source_url: OTHER_GCS,
  license: "CC-BY-SA 4.0",
  registry_source: "repo",
  links: { pipeline: "https://github.com/dataciviclab/repo", parquet: PARQUET, query: "https://example.org/query" },
  ...over,
});

const items = (root) => [...root.querySelectorAll("li")].map((li) => li.textContent.replace(/\s+/g, " ").trim());

for (const locale of ["it", "en"]) {
  const T = TEXT[locale];
  describe(`scheda ${locale}: licenza e Parquet (LIC/R8)`, () => {
    it("nessun link al Parquet, motivazione visibile al suo posto", () => {
      const root = renderProvenance(locale, baseCard());
      const hrefs = [...root.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
      assert.ok(!hrefs.includes(PARQUET), "il Parquet non deve essere un link");
      assert.ok(!hrefs.some((h) => /\.parquet(\?|$)/.test(h)), "nessun link a file .parquet");
      assert.ok(items(root).includes(T.unavailable), T.unavailable);
    });

    it("gli altri link restano, compresi quelli verso lo storage", () => {
      const root = renderProvenance(locale, baseCard());
      const hrefs = [...root.querySelectorAll("a[href]")].map((a) => a.getAttribute("href"));
      assert.deepEqual(hrefs, [OTHER_GCS, "https://github.com/dataciviclab/repo", "https://example.org/query"]);
    });

    it("licenza dichiarata qualificata; licenza assente invariata", () => {
      assert.ok(items(renderProvenance(locale, baseCard())).includes(T.declared), T.declared);
      assert.ok(items(renderProvenance(locale, baseCard({ license: "" }))).includes(T.none), T.none);
    });

    it("senza percorso del Parquet resta il trattino", () => {
      const card = baseCard();
      card.links = { ...card.links, parquet: "" };
      assert.ok(items(renderProvenance(locale, card)).includes(T.noPath), T.noPath);
    });
  });
}
