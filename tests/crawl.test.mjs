import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, crawl, internalLinks, resolveFile } from "../scripts/crawl-url-map.mjs";

function fakeDist() {
  const dist = mkdtempSync(join(tmpdir(), "dcl-crawl-"));
  mkdirSync(join(dist, "metodo"), { recursive: true });
  writeFileSync(join(dist, "index.html"), '<a href="/chi-siamo">x</a>');
  writeFileSync(join(dist, "chi-siamo.html"), '<a href="/metodo/">m</a><a href="/manca">z</a>');
  writeFileSync(join(dist, "metodo", "index.html"), "<p>ok</p>");
  return dist;
}

test("classify: destinazione mancante e' un errore", () => {
  assert.equal(classify({}, 200, 404), "errore");
});

test("classify: dependsOn vince su funzionante", () => {
  assert.equal(classify({ dependsOn: ["U-03"] }, 200, 200), "dipendente");
});

test("classify: vecchio URL non servito -> redirect candidato", () => {
  assert.equal(classify({}, 404, 200), "redirect-candidato");
  assert.equal(classify({}, 200, 200), "funzionante");
});

test("internalLinks: solo href assoluti di sito, senza hash/query", () => {
  const html = '<a href="/a?x=1">1</a><a href="/b#h">2</a><a href="//cdn.x">3</a><a href="https://x.y/">4</a>';
  assert.deepEqual(internalLinks(html).sort(), ["/a", "/b"]);
  assert.deepEqual(internalLinks('x = `<a href="/p/${s.slug}">`'), []);
});

test("resolveFile: clean URLs e slash finale come un host statico", () => {
  const dist = fakeDist();
  assert.ok(resolveFile(dist, "/chi-siamo")?.endsWith("chi-siamo.html"));
  assert.equal(resolveFile(dist, "/chi-siamo/"), null);
  assert.ok(resolveFile(dist, "/metodo/")?.endsWith("index.html"));
  assert.ok(resolveFile(dist, "/metodo")?.endsWith("index.html"));
  assert.equal(resolveFile(dist, "/../etc/passwd"), null);
});

test("crawl: classi e link interni rotti", async () => {
  const dist = fakeDist();
  const map = {
    entries: [
      { from: "/chi-siamo/", to: "/chi-siamo", status: "unchanged" },
      { from: "/", to: "/", status: "unchanged", dependsOn: ["U-03"] },
      { from: "/vecchio/", to: "/nuovo", status: "migrated", redirect: true },
    ],
  };
  const { rows, brokenLinks } = await crawl(map, dist);
  assert.equal(rows[0].class, "redirect-candidato");
  assert.equal(rows[0].slashOnly, true);
  assert.equal(rows[1].class, "dipendente");
  assert.equal(rows[2].class, "errore");
  assert.deepEqual(brokenLinks.map((b) => b.link), ["/manca"]);
});
