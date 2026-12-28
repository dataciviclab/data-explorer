import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

import { DEFAULT_SITE, redirectProblems } from "./seo.mjs";
import { isMigrated, legacyRedirects, localizedHref } from "../src/import/i18n/routes.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "dist/observable");
const metadata = resolve(root, "src/.observablehq/cache/data");
const attachments = new Map();

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

function readPage(route) {
  const file = resolve(output, route);
  return { file, html: readFileSync(file, "utf8") };
}

function readAttachment({ file, html }, name) {
  // Observable registra il nome usato da FileAttachment e il path con hash.
  const registrations = html.matchAll(/registerFile\([^,]+,\s*(\{[^\r\n]+?\})\);/g);
  const attachment = [...registrations]
    .map(([, registration]) => JSON.parse(registration))
    .find((entry) => entry.name === name);
  assert.ok(attachment, `${file}: allegato ${name} non registrato`);
  const path = resolve(dirname(file), attachment.path);
  if (!attachments.has(path)) {
    attachments.set(path, readJson(path));
  }
  return attachments.get(path);
}

test("E-01/E-02 — il catalogo pubblicato alimenta tutte le pagine tematiche", () => {
  const home = readPage("index.html");
  const catalog = readAttachment(home, "./data/catalog.json");
  assert.ok(catalog.datasets.length > 0);
  assert.deepEqual(catalog, readJson(resolve(metadata, "catalog.json")));
  const themes = readJson(resolve(metadata, "themes.json"));
  const configured = readJson(resolve(root, "catalog/themes.json")).temi;
  assert.deepEqual(themes.map(({ slug }) => slug).sort(), configured.map(({ slug }) => slug).sort());
  assert.ok(themes.some((theme) => theme.datasets.length > 0));
  for (const { slug, datasets } of themes) {
    const page = readPage(`temi/${slug}.html`);
    const published = readAttachment(page, "../data/themes.json");
    assert.deepEqual(published.find((theme) => theme.slug === slug)?.datasets, datasets, slug);
  }
});

test("E-04 — le schede pubblicate espongono l'artefatto usato dal dettaglio; le migrate hanno pagina unificata e rimandi", () => {
  const index = readPage("schede/index.html");
  const cards = readAttachment(index, "../data/cards.json");
  assert.ok(Object.hasOwn(cards, "anac-bandi-gara"));
  for (const slug of Object.keys(cards)) {
    if (isMigrated(slug)) {
      for (const locale of ["it", "en"]) {
        const path = localizedHref("catalog-detail", locale, { slug }).href;
        const page = readPage(`${path.slice(1)}.html`);
        const data = `${"../".repeat(path.split("/").length - 2)}data/cards.json`;
        assert.equal(readAttachment(page, data)[slug]?.name, cards[slug].name, path);
      }
      const redirects = legacyRedirects([slug]);
      assert.equal(redirects.length, 3, slug);
      for (const r of redirects) assert.deepEqual(redirectProblems(readPage(`${r.from.slice(1)}.html`).html, r, process.env.DCL_SITE_URL || DEFAULT_SITE), [], r.from);
    } else {
      const page = readPage(`schede/${slug}.html`);
      assert.equal(readAttachment(page, "../data/cards.json")[slug]?.name, cards[slug].name);
    }
    assert.ok(cards[slug].name, slug);
  }
});

test("E-03/E-05/E-06 — dataset, cross-view e geografia puntano agli output locali", () => {
  const dataset = readPage("dataset/farmacie.html");
  assert.ok(readAttachment(dataset, "../data/farmacie.json").per_regione);
  assert.equal(readAttachment(dataset, "../data/regioni.topojson").type, "Topology");

  const crossViews = {
    "entrate-vs-spese": ["entrate-vs-spese"],
    "previsione-vs-consuntivo": ["previsione-vs-consuntivo"],
    "chi-cattura-la-crescita": ["macro", "settori", "dentro-settori", "imprese", "cuneo"]
      .map((part) => `chi-cattura-la-crescita-${part}`),
  };
  for (const [slug, loaders] of Object.entries(crossViews)) {
    const page = readPage(`cross-views/${slug}.html`);
    for (const loader of loaders) readAttachment(page, `../data/${loader}.json`);
  }
});
