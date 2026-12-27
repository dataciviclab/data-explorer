/**
 * Testi pubblici approvati il 22/12/2026: stato della licenza, voci senza
 * pagina, collegamenti alla Query SQL esterna, documenti fuori dal sito.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { buildFrames, licenceState } from "../scripts/frames.mjs";
import { internalReference } from "../scripts/lib/internal-refs.mjs";
import { readPage } from "../scripts/seo.mjs";
import { languageSwitcher, renderFrameAside, renderFrameBand } from "../scripts/shell.mjs";
import { PENDING_STATE, STRINGS, pendingLabelText } from "../src/import/i18n/strings.js";
import { TEXT as DATA_CARD, renderDataCardPage } from "../src/import/pages/data-card.js";
import { TEXT as INDEX, renderDataCardsIndexPage } from "../src/import/pages/data-cards-index.js";
import { TEXT as DOCUMENTATION } from "../src/import/pages/documentation.js";
import { TEXT as CATALOG, renderCatalogPage } from "../src/import/pages/catalog.js";
import { TEXT as EXPLORE, renderExplorePage } from "../src/import/pages/explore.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf-8");

describe("licenza: cornice e provenienza dallo stesso campo di cards.json", () => {
  const entry = (slug, over = {}) => ({ slug, url_slug: slug, name: slug, published: true, has_page: true, page_url: `/dataset/${slug}`, period: {}, ...over });
  const catalog = { updated_at: "2026-12-22", datasets: [entry("con-licenza", { has_card: true }), entry("senza-licenza", { has_card: true }), entry("solo-dashboard")] };
  const cards = { "con-licenza": { license: "CC BY <4.0>" }, "senza-licenza": { license: "" } };
  const frames = buildFrames({ catalog, cards });
  const licence = (path) => frames[path].aside.metadata.find(([k]) => /^(Licenza|Licence)$/.test(k))[1];

  it("scheda con licenza: dichiarata, non verificata (IT ed EN)", () => {
    assert.equal(frames["/schede/con-licenza"].notice.title, "Licenza: dichiarata, non verificata");
    assert.equal(licence("/schede/con-licenza"), "dichiarata, non verificata");
    assert.equal(frames["/en/data-cards/con-licenza"].notice.title, "Licence: declared, not verified");
    assert.equal(licence("/en/data-cards/con-licenza"), "declared, not verified");
    // Stessa dicitura della provenienza nella pagina.
    for (const [locale, path] of [["it", "/schede/con-licenza"], ["en", "/en/data-cards/con-licenza"]]) assert.equal(DATA_CARD[locale].licenseDeclared, `(${licence(path)})`);
  });

  it("scheda senza licenza: non dichiarata (IT ed EN)", () => {
    for (const [locale, path, title] of [["it", "/schede/senza-licenza", "Licenza: non dichiarata"], ["en", "/en/data-cards/senza-licenza", "Licence: not declared"]]) {
      assert.equal(frames[path].notice.title, title);
      assert.equal(licence(path), DATA_CARD[locale].licenseNone);
    }
  });

  it("qualunque dashboard con licenza nella scheda rimanda alla scheda; le altre restano da verificare", () => {
    const { notice } = frames["/dataset/con-licenza"];
    assert.equal(notice.text, "La scheda di questo dataset dichiara la licenza CC BY <4.0>, non ancora verificata. Prima di riutilizzare o ridistribuire i dati verifica i termini d'uso presso la fonte istituzionale originale.");
    const html = renderFrameBand(frames["/dataset/con-licenza"]);
    assert.ok(html.includes('<p><a href="/schede/con-licenza">La scheda di questo dataset</a> dichiara la licenza CC BY &lt;4.0&gt;, non ancora verificata.'), html);
    for (const slug of ["senza-licenza", "solo-dashboard"]) {
      assert.equal(frames[`/dataset/${slug}`].notice.title, "Licenza: da verificare");
      assert.equal(licence(`/dataset/${slug}`), "Da verificare");
      assert.doesNotMatch(renderFrameBand(frames[`/dataset/${slug}`]), /<a /);
    }
  });

  it("senza i dati della scheda lo stato non si deduce", () => {
    assert.equal(licenceState(null, "scheda"), "unregistered");
    assert.equal(licenceState(undefined, "dataset"), "unregistered");
  });

  it("nessuna cornice promette download o contiene riferimenti interni", () => {
    for (const f of Object.values(frames)) {
      for (const part of `${renderFrameBand(f)}${renderFrameAside(f)}`.split(/<[^>]+>/)) assert.equal(internalReference(part), null, part);
    }
  });
});

describe("voci senza pagina: uno stato per voce (R-06)", () => {
  it("«in arrivo» solo per le funzioni pianificate, «non disponibile» per le decisioni aperte", () => {
    assert.deepEqual(PENDING_STATE, { observatories: "planned", visualizations: "planned", labOps: "unavailable", sqlQuery: "unavailable" });
    assert.equal(pendingLabelText("visualizations", "en"), "· coming soon");
    assert.equal(pendingLabelText("labOps", "en"), "· not available");
    assert.throws(() => pendingLabelText("altro"), /stato non dichiarato/);
  });
  it("Esplora, Documentazione e home usano gli stessi stati", () => {
    for (const locale of ["it", "en"]) {
      assert.equal(EXPLORE[locale].sqlPendingLabel.trim(), pendingLabelText("sqlQuery", locale));
      assert.ok(DOCUMENTATION[locale].sqlPending.endsWith(pendingLabelText("sqlQuery", locale)));
      assert.ok(DOCUMENTATION[locale].asidePending.endsWith(pendingLabelText("labOps", locale)));
      const home = read(locale === "it" ? "src/index.md" : "src/en/index.md");
      assert.ok(home.includes(`<span class="dcl-pending-label"> ${pendingLabelText("visualizations", locale)}</span>`));
    }
  });
  it("title: descrivono la sezione, senza codici e senza ripetere lo stato", () => {
    for (const locale of ["it", "en"]) {
      const { label, ...titles } = STRINGS[locale].pending;
      for (const t of Object.values(titles)) {
        assert.equal(internalReference(t), null, t);
        for (const state of Object.values(label)) assert.ok(!t.includes(state.replace("· ", "")), t);
      }
    }
  });
  it("selettore EN: non disponibile fuori dal perimetro, in arrivo se la traduzione è prevista", () => {
    assert.match(languageSwitcher("/dataset/x"), /title="English version not available for this page".*· non disponibile/);
    assert.match(languageSwitcher("/metodo/documentazione/guida-di-prova"), /title="English version of this page".*· in arrivo/);
  });
});

describe("Query SQL: strumento esterno, nessun collegamento perso", () => {
  const URL_SQL = "https://dataciviclab-dashboard.streamlit.app/Query_SQL";
  const line = `- [Query SQL — strumento esterno](${URL_SQL}). Potrebbe essere necessario accedere. Seleziona manualmente il dataset.`;
  it("45 dashboard e 2 viste incrociate, una volta per pagina", () => {
    const pages = ["src/dataset", "src/cross-views"].flatMap((d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith(".md")).map((f) => `${d}/${f}`));
    const linked = pages.filter((p) => read(p).includes(URL_SQL));
    for (const p of linked) assert.equal(read(p).split(/\r?\n/).filter((l) => l === line).length, 1, p);
    assert.equal(linked.filter((p) => p.startsWith("src/dataset/")).length, readdirSync(join(ROOT, "src/dataset")).filter((f) => f.endsWith(".md")).length, "tutte le dashboard");
    assert.deepEqual(linked.filter((p) => p.startsWith("src/cross-views/")), ["src/cross-views/entrate-vs-spese.md", "src/cross-views/previsione-vs-consuntivo.md"]);
  });
  it("schede IT ed EN: solo la prima parte è il collegamento", () => {
    assert.ok(read("scripts/build_cards.py").includes(`QUERY_SQL_URL = "${URL_SQL}"`));
    assert.ok(renderDataCardPage("it").includes('<li><a href="${card.links.query}">Query SQL — strumento esterno</a>. Potrebbe essere necessario accedere. Seleziona manualmente il dataset.</li>'));
    assert.ok(renderDataCardPage("en").includes('<li><a href="${card.links.query}">SQL queries — external tool</a>. Sign-in may be required. Select the dataset manually.</li>'));
  });
});

describe("documenti tecnici fuori dal sito", () => {
  it("nessun Markdown in src/data: Framework lo pubblicherebbe come pagina", () => {
    assert.deepEqual(readdirSync(join(ROOT, "src/data")).filter((f) => f.endsWith(".md")), []);
    assert.ok(existsSync(join(ROOT, "docs/data-loader.md")));
    assert.ok(read("CONTRIBUTING.md").includes("docs/data-loader.md"));
  });
});

describe("description fisse di Esplora e Catalogo", () => {
  // Framework non pubblica il campo `description` del front matter: serve il meta in `head`.
  for (const [name, text, render] of [["Esplora", EXPLORE, renderExplorePage], ["Catalogo", CATALOG, renderCatalogPage]]) {
    for (const locale of ["it", "en"]) {
      it(`${name} (${locale}): il meta arriva nel head`, () => {
        const head = /^head: (.+)$/m.exec(render(locale))?.[1];
        assert.equal(JSON.parse(head), `<meta name="description" content="${text[locale].description}">`);
        assert.doesNotMatch(text[locale].description, /["<>]/);
      });
    }
  }
});

describe("indici delle schede: ancora del titolo precedente", () => {
  for (const [locale, former, title] of [["it", "schede-dataset-pilota", "Schede dataset"], ["en", "dataset-sheets-pilot", "Dataset sheets"]]) {
    it(`${locale}: #${former} resta valida, una sola volta, e l'introduzione dà ancora la description`, () => {
      const md = renderDataCardsIndexPage(locale);
      assert.equal(md.split(`id="${former}"`).length, 2);
      const paragraph = md.match(new RegExp(`^<p id="${former}">.+</p>$`, "m"))?.[0];
      assert.ok(paragraph, "ancora sul paragrafo introduttivo");
      const { intro } = readPage(`<!doctype html><html lang="${locale}"><head></head><body><h1>${title}</h1>${paragraph}</body></html>`);
      assert.equal(intro.runtime, false);
      assert.equal(intro.text, INDEX[locale].intro);
      assert.match(md, new RegExp(`^# ${title}$`, "m"));
    });
  }
});
