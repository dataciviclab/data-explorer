/**
 * Crawl HTTP locale (U-06, D-U06-14) su un build di prova: verde dopo `runSeo`,
 * rosso in ciascuno dei sei casi concordati. Server su 127.0.0.1, nessuna rete
 * esterna: gira anche nel job `offline`.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { localPath, seoCrawl } from "../scripts/seo-crawl.mjs";
import { runSeo } from "../scripts/seo.mjs";
import { MIGRATED_PAGES, MIGRATED_STUBS, migratedPages } from "./migrated-fixture.mjs";

const SITE = "https://explorer.dataciviclab.org";
const doc = (lang, head = "", body = "") =>
  `<!DOCTYPE html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<title>P</title>${head}\n</head>\n<body>${body}</body>\n</html>\n`;
const PAGES = {
  "index.html": doc("it", "", '<a href="./esplora">Esplora</a><a href="/dataset/farmacie">Farmacie</a><a href="https://github.com/x">esterno</a><a href="mailto:a@b.c">m</a>'),
  "en/index.html": doc("en", "", '<a href="/en/explore">Explore</a>'),
  "esplora.html": doc("it", "", '<a href="/">Home</a>'),
  "en/explore.html": doc("en"),
  "dataset/farmacie.html": doc("it"),
  "progetti/ecosistema.html": doc("it", '<meta name="robots" content="noindex">'),
  "data/README.html": doc("it"),
  ...Object.fromEntries(migratedPages((lang) => doc(lang)).map((p) => [p.rel, p.html])),
};

function build() {
  const root = mkdtempSync(join(tmpdir(), "dcl-seo-crawl-"));
  const dist = join(root, "observable");
  for (const [rel, html] of Object.entries(PAGES)) {
    mkdirSync(dirname(join(dist, rel)), { recursive: true });
    writeFileSync(join(dist, rel), html);
  }
  const r = runSeo({ dist, outDir: join(root, "seo"), site: SITE, artifacts: null, guideDates: new Map(), snapshot: null, data: { catalog: null, cards: null, themes: null } });
  assert.deepEqual(r.errors, []);
  return { root, dist };
}

async function withBuild(mutate, check) {
  const { root, dist } = build();
  try {
    if (mutate) mutate(dist);
    await check(await seoCrawl({ dist, site: SITE }));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
const edit = (dist, rel, fn) => writeFileSync(join(dist, rel), fn(readFileSync(join(dist, rel), "utf-8")));
const kinds = (r) => r.failures.map((f) => f.kind);

describe("seo-crawl", () => {
  it("build coerente: nessun errore, link esterni ignorati, entro il budget", async () => {
    await withBuild(null, (r) => {
      assert.deepEqual(r.failures, []);
      assert.equal(r.stats.pages, 7 + MIGRATED_PAGES + MIGRATED_STUBS);
      assert.equal(r.stats.sitemap, 5 + MIGRATED_PAGES, "i rimandi restano fuori dalla sitemap");
      assert.ok(r.stats.seconds < 30);
    });
  });

  it("1. link interno rotto", async () => {
    await withBuild((d) => rmSync(join(d, "dataset/farmacie.html")), (r) => assert.ok(kinds(r).includes("link interno non 200")));
  });

  it("2. hreflang non reciproci", async () => {
    await withBuild(
      (d) => edit(d, "en/explore.html", (h) => h.replace(/<link rel="alternate" hreflang="x-default"[^>]*>/, "")),
      (r) => assert.ok(kinds(r).includes("hreflang non reciproci"))
    );
  });

  it("3. canonical mancante o duplicato", async () => {
    await withBuild((d) => edit(d, "esplora.html", (h) => h.replace(/<link rel="canonical"[^>]*>/, "")), (r) =>
      assert.ok(r.failures.some((f) => f.kind === "canonical mancante o duplicato" && f.detail.includes("nessun canonical")))
    );
    await withBuild(
      (d) => edit(d, "esplora.html", (h) => h.replace("</head>", `<link rel="canonical" href="${SITE}/esplora"></head>`)),
      (r) => assert.ok(r.failures.some((f) => f.detail.includes("2 canonical")))
    );
  });

  it("4. sitemap diversa dalle pagine indicizzabili", async () => {
    await withBuild((d) => writeFileSync(join(d, "chi-siamo.html"), doc("it", `<link rel="canonical" href="${SITE}/chi-siamo">`)), (r) =>
      assert.ok(r.failures.some((f) => f.kind === "sitemap diversa dalle pagine indicizzabili" && f.detail.startsWith("/chi-siamo")))
    );
  });

  it("5. noindex in sitemap", async () => {
    await withBuild((d) => edit(d, "dataset/farmacie.html", (h) => h.replace("</head>", '<meta name="robots" content="noindex"></head>')), (r) =>
      assert.ok(kinds(r).includes("noindex in sitemap"))
    );
  });

  it("6. robots incoerente", async () => {
    await withBuild((d) => writeFileSync(join(d, "robots.txt"), "User-agent: *\nDisallow: /data/\n"), (r) => {
      const details = r.failures.filter((f) => f.kind === "robots incoerente").map((f) => f.detail);
      assert.ok(details.some((x) => x.includes("Disallow")));
      assert.ok(details.some((x) => x.includes("Sitemap")));
    });
    await withBuild((d) => rmSync(join(d, "robots.txt")), (r) => assert.ok(kinds(r).includes("robots incoerente")));
  });

  it("localPath: relativi e assoluti sull'host, esterni e ancore esclusi", () => {
    const page = `${SITE}/metodo/`;
    assert.equal(localPath("./documentazione/", page, SITE), "/metodo/documentazione/");
    assert.equal(localPath("../esplora?x=1#y", page, SITE), "/esplora");
    assert.equal(localPath(`${SITE}/catalogo`, page, SITE), "/catalogo");
    assert.equal(localPath("https://github.com/dataciviclab", page, SITE), null);
    assert.equal(localPath("#sezione", page, SITE), null);
    assert.equal(localPath("mailto:info@example.org", page, SITE), null);
    assert.equal(localPath("/x/${slug}", page, SITE), null);
  });
});
