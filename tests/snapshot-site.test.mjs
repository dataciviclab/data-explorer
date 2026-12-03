/**
 * Test per scripts/snapshot-site.mjs — il sito installa uno snapshot (U-02, R-01).
 *
 * Contratto: si installa solo uno snapshot completo e integro rispetto al
 * checkout del sito; nessun ripiego; lo SHA installato finisce nell'output.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { check, expectedFiles, install, stamp, verifySnapshot } from "../scripts/snapshot-site.mjs";

const SHA = "c".repeat(40);

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, "utf-8");
}

/** Checkout del sito con i loader indicati e uno snapshot coerente. */
function fixture({ loaders = ["catalog", "farmacie"], slugs = ["open-inps"] } = {}) {
  const base = mkdtempSync(join(tmpdir(), "u02-"));
  const root = join(base, "site");
  const snap = join(base, "snap");
  for (const name of loaders) put(join(root, "src/data", `${name}.json.py`), "");
  put(join(root, "src/progetti/index.md"), "indice sorgente");
  const projects = { projects: slugs.map((slug) => ({ slug })) };
  const contents = new Map();
  for (const name of loaders) contents.set(`data/${name}.json`, JSON.stringify([{ name }]));
  contents.set("cards/cards.json", JSON.stringify({ farmacie: {} }));
  contents.set("projects/projects.json", JSON.stringify(projects));
  for (const slug of slugs) contents.set(`projects/pages/${slug}.md`, `---\ntitle: ${slug}\n---\n`);
  const kinds = expectedFiles(loaders, projects);
  const files = [];
  for (const [rel, text] of contents) {
    put(join(snap, rel), text);
    const bytes = Buffer.byteLength(text);
    files.push({ path: rel, kind: kinds.get(rel), sha256: createHash("sha256").update(text).digest("hex"), bytes });
  }
  const index = {
    schema_version: 1,
    snapshot_id: "2026-12-04T04:00:00Z-1",
    generated_at: "2026-12-04T04:00:00Z",
    source_commit: "a".repeat(40),
    inputs: [{ id: "acb_topic_index", source_updated_at: "2026-12-04T00:10:00", freshness: "fresh" }],
    files,
    validation: { status: "passed", checks: ["schema"] },
  };
  put(join(snap, "index.json"), JSON.stringify(index));
  return { base, root, snap, index };
}

test("uno snapshot completo e integro si installa nelle destinazioni del sito", () => {
  const { base, root, snap } = fixture();
  const { errors, installed } = install(snap, { root, sha: SHA });
  assert.deepEqual(errors, []);
  assert.equal(installed.sha, SHA);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "src/data/farmacie.json"), "utf-8")), [{ name: "farmacie" }]);
  assert.ok(existsSync(join(root, "src/data/cards.json")));
  assert.ok(existsSync(join(root, "src/data/projects.json")));
  assert.ok(existsSync(join(root, "src/progetti/open-inps.md")));
  assert.equal(readFileSync(join(root, "src/progetti/index.md"), "utf-8"), "indice sorgente");
  rmSync(base, { recursive: true, force: true });
});

test("un loader del sito senza output nello snapshot blocca l'installazione", () => {
  const { base, root, snap } = fixture();
  put(join(root, "src/data/nuovo.json.py"), "");
  const { errors } = install(snap, { root, sha: SHA });
  assert.ok(errors.includes("completezza: manca data/nuovo.json"));
  assert.ok(!existsSync(join(root, "src/data/farmacie.json")), "nessuna installazione parziale");
  rmSync(base, { recursive: true, force: true });
});

test("file alterato, file in più o SHA non valido: nessun ripiego", () => {
  const { base, root, snap } = fixture();
  put(join(snap, "data/farmacie.json"), "[]");
  put(join(snap, "data/orfano.json"), "[1]");
  const errors = verifySnapshot(snap, { root, sha: "main" });
  assert.ok(errors.includes("checksum: sha256 diverso per data/farmacie.json"));
  assert.ok(errors.includes("completezza: file non indicizzato data/orfano.json"));
  assert.ok(errors.includes("SHA dello snapshot non valido: main"));
  rmSync(base, { recursive: true, force: true });
});

test("uno snapshot non validato dal job dati non si installa", () => {
  const { base, root, snap, index } = fixture();
  put(join(snap, "index.json"), JSON.stringify({ ...index, validation: { status: "failed" } }));
  assert.ok(verifySnapshot(snap, { root, sha: SHA }).includes("lo snapshot non risulta validato dal job dati"));
  rmSync(base, { recursive: true, force: true });
});

test("stamp scrive nell'output lo snapshot online; senza installazione fallisce", () => {
  const { base, root, snap } = fixture();
  const dist = join(base, "dist");
  mkdirSync(dist);
  assert.throws(() => stamp(dist, { root }), /nessuno snapshot installato/);
  install(snap, { root, sha: SHA });
  stamp(dist, { root });
  const online = JSON.parse(readFileSync(join(dist, "_snapshot.json"), "utf-8"));
  assert.equal(online.sha, SHA);
  assert.equal(online.snapshot_id, "2026-12-04T04:00:00Z-1");
  assert.equal(online.inputs[0].source_updated_at, "2026-12-04T00:10:00");
  rmSync(base, { recursive: true, force: true });
});

test("check è fail-closed: segnala gli artefatti mancanti senza generarli", () => {
  const { base, root, snap } = fixture();
  assert.ok(check({ root }).some((e) => e.startsWith("src/data/cards.json assente")));
  install(snap, { root, sha: SHA });
  assert.deepEqual(check({ root }), []);
  rmSync(join(root, "src/progetti/open-inps.md"));
  assert.deepEqual(check({ root }), ["src/progetti/open-inps.md assente"]);
  rmSync(base, { recursive: true, force: true });
});

test("l'elenco atteso coincide con quello di scripts/snapshot.py", () => {
  const expected = expectedFiles(["b", "a"], { projects: [{ slug: "open-inps" }, { slug: "ecosistema" }] });
  assert.deepEqual([...expected.keys()].sort(), [
    "cards/cards.json", "data/a.json", "data/b.json", "projects/pages/open-inps.md", "projects/projects.json",
  ]);
});
