import test from "node:test";
import assert from "node:assert/strict";
import { isNoindex, routeOf, sitemapXml } from "../scripts/write-sitemap.mjs";

test("routeOf traduce i file costruiti in percorsi pubblici", () => {
  assert.equal(routeOf("index.html"), "/");
  assert.equal(routeOf("chi-siamo.html"), "/chi-siamo");
  assert.equal(routeOf("progetti/index.html"), "/progetti/");
  assert.equal(routeOf("metodo/documentazione/glossario.html"), "/metodo/documentazione/glossario");
  assert.equal(routeOf("404.html"), null);
});

test("sitemapXml elenca ogni URL una volta, ordinato, con l'host dato", () => {
  const xml = sitemapXml("https://example.org/", ["/b", "/a", "/a", "/"]);
  assert.deepEqual(
    xml.match(/<loc>[^<]+<\/loc>/g),
    ["<loc>https://example.org/</loc>", "<loc>https://example.org/a</loc>", "<loc>https://example.org/b</loc>"]
  );
});

test("isNoindex riconosce il meta robots noindex e ignora le altre pagine", () => {
  assert.equal(isNoindex('<head><meta name="robots" content="noindex"></head>'), true);
  assert.equal(isNoindex('<meta name="robots" content="noindex, follow">'), true);
  assert.equal(isNoindex('<meta name="description" content="noindex nel testo">'), false);
  assert.equal(isNoindex("<head></head>"), false);
});
