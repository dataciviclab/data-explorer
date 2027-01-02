import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, crawl, internalLinks, resolveFile, startServer } from "../scripts/crawl-url-map.mjs";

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

test("resolveFile: un collegamento che esce dalla cartella non si segue", () => {
  const dist = fakeDist();
  const fuori = fakeDist();
  // `junction` vale solo su Windows, dove non richiede privilegi; altrove è ignorato.
  symlinkSync(fuori, join(dist, "esce"), "junction");
  symlinkSync(join(dist, "metodo"), join(dist, "resta"), "junction");
  assert.equal(resolveFile(dist, "/esce/chi-siamo"), null);
  assert.ok(resolveFile(dist, "/resta/")?.endsWith("index.html"));
});

test("startServer: un URL malformato riceve 400 e il server continua", async () => {
  const dist = fakeDist();
  const server = await startServer(dist);
  const stato = async (p) => (await fetch(`http://127.0.0.1:${server.address().port}${p}`)).status;
  try {
    assert.equal(await stato("/%ZZ"), 400);
    assert.equal(await stato("/%"), 400);
    assert.equal(await stato("/..%2f..%2fetc%2fpasswd"), 404);
    assert.equal(await stato("/chi-siamo"), 200);
    rmSync(dist, { recursive: true });
    assert.equal(await stato("/chi-siamo"), 404);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
