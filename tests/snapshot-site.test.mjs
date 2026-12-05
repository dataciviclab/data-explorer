/**
 * Test per scripts/snapshot-site.mjs — il sito installa uno snapshot (U-02, R-01).
 *
 * Contratto: si installa solo uno snapshot completo e integro rispetto al
 * checkout del sito; nessun ripiego; lo SHA installato finisce nell'output.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  check, expectedFiles, install, sourceUpdatedAt, staleSources, stamp, verifySnapshot, withSnapshotMeta,
} from "../scripts/snapshot-site.mjs";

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
    files.push({
      path: rel, kind: kinds.get(rel), sha256: createHash("sha256").update(text).digest("hex"), bytes,
      rows: null, producer: "test", produced_at: "2026-12-04T04:00:00Z", reused_from: null, source_updated_at: null,
    });
  }
  const index = {
    schema_version: 1,
    snapshot_id: "2026-12-04T04:00:00Z-1",
    generated_at: "2026-12-04T04:00:00Z",
    source_commit: "a".repeat(40),
    producer: { repository: "dataciviclab/data-explorer", workflow: "data.yml", run_id: 77, run_attempt: 1, trigger: "schedule" },
    parent_snapshot: null,
    last_run: { at: "2026-12-04T04:00:30Z", run_id: 77, run_attempt: 1, trigger: "schedule", data_changed: true },
    inputs: [{
      id: "acb_topic_index", url: "https://example.org/topic_index.json", source_updated_at: "2026-12-04T00:10:00",
      fetched_at: "2026-12-04T04:00:00Z", sha256: "0".repeat(64), freshness: "fresh",
    }],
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
  assert.ok(verifySnapshot(snap, { root, sha: SHA }).includes('schema: index.validation.status: deve valere "passed"'));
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
  assert.ok(check({ root }).includes("src/progetti/open-inps.md assente"));
  rmSync(base, { recursive: true, force: true });
});

test("l'elenco atteso coincide con quello di scripts/snapshot.py", () => {
  const expected = expectedFiles(["b", "a"], { projects: [{ slug: "open-inps" }, { slug: "ecosistema" }] });
  assert.deepEqual([...expected.keys()].sort(), [
    "cards/cards.json", "data/a.json", "data/b.json", "projects/pages/open-inps.md", "projects/projects.json",
  ]);
});

// ── Lotto C ────────────────────────────────────────────────────────────────

const NOW = Date.parse("2026-12-04T06:00:00Z");

test("check: senza l'output di un loader il build da snapshot non parte (nessun Python)", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  rmSync(join(root, "src/data/farmacie.json"));
  const errors = check({ root });
  assert.ok(errors.length >= 1);
  assert.match(errors[0], /^src\/data\/farmacie\.json assente \(output del loader farmacie\)/);
  rmSync(base, { recursive: true, force: true });
});

test("check non dipende dall'impronta projects.inputs.json di ensure-projects (review #328)", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  assert.ok(!existsSync(join(root, "src/data/projects.inputs.json")));
  assert.deepEqual(check({ root }), []);
  rmSync(base, { recursive: true, force: true });
});

test("check: projects.json corrotto è un errore, non un'eccezione", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  put(join(root, "src/data/projects.json"), "{tronc");
  assert.match(check({ root }).join("\n"), /projects\.json non valido/);
  rmSync(base, { recursive: true, force: true });
});

test("un'impronta dei progetti nello snapshot è un file non indicizzato", () => {
  const { base, root, snap } = fixture();
  put(join(snap, "projects/projects.inputs.json"), "{}");
  assert.ok(verifySnapshot(snap, { root, sha: SHA }).includes("completezza: file non indicizzato projects/projects.inputs.json"));
  rmSync(base, { recursive: true, force: true });
});

test("snapshot incompleto, corrotto o non valido: install fallisce senza installare", () => {
  for (const damage of [
    (snap) => rmSync(join(snap, "data/catalog.json")),
    (snap) => put(join(snap, "index.json"), "{non json"),
    (snap) => rmSync(join(snap, "index.json")),
    (snap, index) => put(join(snap, "index.json"), JSON.stringify({ ...index, schema_version: 2 })),
    (snap, index) => put(join(snap, "index.json"), JSON.stringify({ ...index, source_commit: "x" })),
  ]) {
    const { base, root, snap, index } = fixture();
    damage(snap, index);
    const result = install(snap, { root, sha: SHA, now: NOW });
    assert.ok(result.errors.length > 0);
    assert.ok(!existsSync(join(root, "src/data/farmacie.json")), "nessuna installazione parziale");
    rmSync(base, { recursive: true, force: true });
  }
});

test("freschezza nel sito: avviso con --stale warn, errore con --stale error", () => {
  const late = Date.parse("2026-12-06T06:00:00Z");
  const { base, root, snap, index } = fixture();
  assert.deepEqual(staleSources(index, { now: NOW }), []);
  assert.ok(staleSources(index, { now: late }).some((m) => /acb_topic_index aggiornata 53\.8 h fa \(soglia 26 h\)/.test(m)));
  const warned = install(snap, { root, sha: SHA, now: late });
  assert.deepEqual(warned.errors, []);
  assert.deepEqual(warned.warnings.map((w) => w.split(":")[0]), ["freschezza operativa", "freschezza"]);
  rmSync(join(root, "src/data"), { recursive: true, force: true });
  put(join(root, "src/data/catalog.json.py"), "");
  put(join(root, "src/data/farmacie.json.py"), "");
  const blocked = install(snap, { root, sha: SHA, now: late, stale: "error" });
  assert.equal(blocked.errors.length, 2); // fonte e run del job dati oltre soglia
  assert.ok(!existsSync(join(root, "src/data/farmacie.json")));
  assert.deepEqual(install(snap, { root, sha: SHA, stale: "off" }).errors, ["--stale off non ammesso (warn|error)"]);
  rmSync(base, { recursive: true, force: true });
});

test("stamp: <meta> con SHA e data della fonte in ogni pagina; tre date distinte", () => {
  const { base, root, snap } = fixture();
  const dist = join(base, "dist");
  put(join(dist, "index.html"), "<!doctype html><html><head><title>x</title></head><body></body></html>");
  put(join(dist, "dataset/a.html"), "<html><head></head><body></body></html>");
  install(snap, { root, sha: SHA, now: NOW });
  const stamped = stamp(dist, { root });
  for (const page of ["index.html", "dataset/a.html"]) {
    const html = readFileSync(join(dist, page), "utf-8");
    assert.ok(html.includes(`<meta name="dcl:snapshot" content="${SHA}"><meta name="dcl:data-updated" content="2026-12-04T00:10:00Z"></head>`));
  }
  assert.equal(stamped.generated_at, "2026-12-04T04:00:00Z");
  assert.equal(stamped.source_updated_at, "2026-12-04T00:10:00Z");
  assert.equal(stamped.last_run.at, "2026-12-04T04:00:30Z");
  // idempotente: un secondo stamp non duplica i <meta>
  stamp(dist, { root });
  assert.equal(readFileSync(join(dist, "index.html"), "utf-8").split("dcl:snapshot").length, 2);
  rmSync(base, { recursive: true, force: true });
});

test("freschezza operativa dall'indice: run a dati invariati, run mancante, snapshot fermo", () => {
  const base = { inputs: [{ id: "acb_topic_index", source_updated_at: "2026-12-04T00:10:00Z" }] };
  // run riuscita a dati invariati: generated_at vecchio, last_run recente → nessun avviso
  const unchanged = { ...base, generated_at: "2026-12-01T04:00:00Z", last_run: { at: "2026-12-04T04:05:00Z", data_changed: false } };
  assert.deepEqual(staleSources(unchanged, { now: NOW }), []);
  // indice senza last_run (precedente alla decisione): avviso esplicito
  assert.match(staleSources(base, { now: NOW })[0], /^freschezza operativa: ultima run del job dati non registrata/);
  // snapshot non aggiornato (le run falliscono e non pubblicano): last_run fermo → avviso
  const stuck = { ...base, last_run: { at: "2026-12-02T04:05:00Z", data_changed: true } };
  assert.match(staleSources(stuck, { now: NOW })[0], /^freschezza operativa: ultima run riuscita del job dati 49\.9 h fa/);
});

test("indice con last_run.at non valido: non si installa", () => {
  const { base, root, snap, index } = fixture();
  put(join(snap, "index.json"), JSON.stringify({ ...index, last_run: { at: "ieri" } }));
  assert.ok(verifySnapshot(snap, { root, sha: SHA }).includes("schema: index.last_run.at: formato non valido"));
  rmSync(base, { recursive: true, force: true });
});

test("check: senza installazione registrata (.snapshot/installed.json) il build non parte", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  rmSync(join(root, ".snapshot"), { recursive: true });
  assert.match(check({ root }).join("\n"), /\.snapshot\/installed\.json assente/);
  rmSync(base, { recursive: true, force: true });
});

test("stamp fallisce su una pagina senza head esplicito", () => {
  const { base, root, snap } = fixture();
  const dist = join(base, "dist");
  put(join(dist, "rotta.html"), "<p>senza head</p>");
  install(snap, { root, sha: SHA, now: NOW });
  assert.throws(() => stamp(dist, { root }), /<meta> dello snapshot non inseribile/);
  assert.ok(!existsSync(join(dist, "_snapshot.json")));
  rmSync(base, { recursive: true, force: true });
});

test("sourceUpdatedAt sceglie la fonte più recente, data senza fuso letta come UTC", () => {
  assert.equal(sourceUpdatedAt({ inputs: [
    { source_updated_at: "2026-12-03T10:00:00" }, { source_updated_at: "2026-12-04T01:00:00+01:00" }, { source_updated_at: null },
  ] }), "2026-12-04T00:00:00Z");
  assert.equal(sourceUpdatedAt({ inputs: [] }), null);
  assert.equal(withSnapshotMeta("<p>", { sha: SHA, inputs: [] }).errore !== undefined, true);
});

test("install fissa la data di modifica dei file a produced_at: stesso snapshot, stesso sito", () => {
  const { base, root, snap, index } = fixture();
  const withTimes = { ...index, files: index.files.map((f) => ({ ...f, produced_at: "2026-12-03T10:00:00Z" })) };
  put(join(snap, "index.json"), JSON.stringify(withTimes));
  install(snap, { root, sha: SHA, now: NOW });
  assert.equal(statSync(join(root, "src/data/farmacie.json")).mtime.toISOString(), "2026-12-03T10:00:00.000Z");
  rmSync(base, { recursive: true, force: true });
});

// ── H2 (review di Codex): installazione atomica e integrità ──────────────────

/** Secondo snapshot con contenuti diversi nello stesso checkout. */
function secondSnapshot(base, { slugs = ["open-inps"] } = {}) {
  const other = fixture({ slugs });
  for (const name of ["catalog", "farmacie"]) put(join(other.snap, `data/${name}.json`), JSON.stringify([{ name, v: 2 }]));
  const index = JSON.parse(readFileSync(join(other.snap, "index.json"), "utf-8"));
  for (const entry of index.files) {
    const text = readFileSync(join(other.snap, entry.path));
    entry.sha256 = createHash("sha256").update(text).digest("hex");
    entry.bytes = text.length;
  }
  put(join(other.snap, "index.json"), JSON.stringify(index));
  return other;
}

test("EPERM durante la sostituzione: rollback completo, snapshot precedente e SHA preservati", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  const before = readFileSync(join(root, "src/data/farmacie.json"), "utf-8");
  const other = secondSnapshot(base);
  let moves = 0;
  const rename = (from, to) => {
    // il terzo spostamento verso il checkout fallisce come un file bloccato su Windows
    if (from.includes("staging-") && to.includes(join("site", "src")) && ++moves === 3) {
      throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
    }
    return renameSync(from, to);
  };
  const result = install(other.snap, { root, sha: "d".repeat(40), now: NOW, ops: { rename } });
  assert.match(result.errors[0], /^installazione annullata: EPERM/);
  assert.match(result.errors[1], /^ripristinato lo snapshot precedente cccccc/);
  assert.equal(readFileSync(join(root, "src/data/farmacie.json"), "utf-8"), before);
  assert.equal(JSON.parse(readFileSync(join(root, ".snapshot/installed.json"), "utf-8")).sha, SHA);
  assert.deepEqual(check({ root }), []);
  assert.deepEqual(readdirSync(join(root, ".snapshot")), ["installed.json"], "staging rimosso");
  rmSync(base, { recursive: true, force: true });
  rmSync(other.base, { recursive: true, force: true });
});

test("errore durante la copia in staging: nessun artefatto toccato, nessuno SHA registrato", () => {
  const { base, root, snap } = fixture();
  let copies = 0;
  const copy = (from, to) => {
    if (++copies === 2) throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
    return copyFileSync(from, to);
  };
  const result = install(snap, { root, sha: SHA, now: NOW, ops: { copy } });
  assert.match(result.errors[0], /^installazione annullata: EPERM/);
  assert.equal(result.errors[1], "nessuno snapshot installato");
  assert.ok(!existsSync(join(root, "src/data/catalog.json")));
  assert.ok(!existsSync(join(root, ".snapshot/installed.json")));
  rmSync(base, { recursive: true, force: true });
});

test("una nuova installazione toglie le pagine progetto dello snapshot precedente", () => {
  const { base, root, snap } = fixture({ slugs: ["open-inps", "vecchio"] });
  install(snap, { root, sha: SHA, now: NOW });
  assert.ok(existsSync(join(root, "src/progetti/vecchio.md")));
  const other = secondSnapshot(base, { slugs: ["open-inps"] });
  assert.deepEqual(install(other.snap, { root, sha: "d".repeat(40), now: NOW }).errors, []);
  assert.ok(!existsSync(join(root, "src/progetti/vecchio.md")));
  assert.equal(readFileSync(join(root, "src/progetti/index.md"), "utf-8"), "indice sorgente", "sorgenti mai toccate");
  assert.deepEqual(check({ root }), []);
  rmSync(base, { recursive: true, force: true });
  rmSync(other.base, { recursive: true, force: true });
});

test("un JSON modificato dopo install fa fallire check (il prebuild)", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  put(join(root, "src/data/farmacie.json"), JSON.stringify([{ manomesso: true }]));
  assert.deepEqual(check({ root }), ["checksum: src/data/farmacie.json modificato dopo l'installazione dello snapshot ccccccc"]);
  rmSync(base, { recursive: true, force: true });
});

test("_snapshot.json non pubblica l'elenco degli artefatti", () => {
  const { base, root, snap } = fixture();
  const dist = join(base, "dist");
  put(join(dist, "index.html"), "<html><head></head><body></body></html>");
  install(snap, { root, sha: SHA, now: NOW });
  const stamped = stamp(dist, { root });
  assert.equal(stamped.artifacts, undefined);
  assert.equal(stamped.files, 5);
  rmSync(base, { recursive: true, force: true });
});

// ── H2 (seconda verifica di Codex): pagine generate estranee ─────────────────

test("prima installazione dopo il percorso loader: pagine generate estranee tolte, sorgenti intatte", () => {
  const { base, root, snap } = fixture();
  // build_projects.py del percorso con i loader: pagine generate, nessun installed.json
  put(join(root, "src/progetti/solo-loader.md"), "---\ntitle: solo loader\n---\n");
  put(join(root, "src/progetti/open-inps.md"), "---\ntitle: vecchia\n---\n");
  put(join(root, "src/progetti/ecosistema.md"), "sorgente");
  assert.ok(!existsSync(join(root, ".snapshot/installed.json")));
  assert.ok(check({ root }).length > 0, "senza snapshot il build da snapshot non parte");
  assert.deepEqual(install(snap, { root, sha: SHA, now: NOW }).errors, []);
  assert.ok(!existsSync(join(root, "src/progetti/solo-loader.md")));
  assert.equal(readFileSync(join(root, "src/progetti/index.md"), "utf-8"), "indice sorgente");
  assert.equal(readFileSync(join(root, "src/progetti/ecosistema.md"), "utf-8"), "sorgente");
  assert.deepEqual(check({ root }), []);
  rmSync(base, { recursive: true, force: true });
});

test("rimozione delle pagine estranee dentro il rollback: un errore le rimette al loro posto", () => {
  const { base, root, snap } = fixture();
  put(join(root, "src/progetti/solo-loader.md"), "---\ntitle: solo loader\n---\n");
  let moves = 0;
  const rename = (from, to) => {
    if (from.includes("staging-") && ++moves === 2) throw Object.assign(new Error("operation not permitted"), { code: "EPERM" });
    return renameSync(from, to);
  };
  const result = install(snap, { root, sha: SHA, now: NOW, ops: { rename } });
  assert.match(result.errors[0], /^installazione annullata: EPERM/);
  assert.equal(readFileSync(join(root, "src/progetti/solo-loader.md"), "utf-8"), "---\ntitle: solo loader\n---\n");
  assert.ok(!existsSync(join(root, ".snapshot/installed.json")));
  rmSync(base, { recursive: true, force: true });
});

test("check: una pagina generata aggiunta dopo install ferma il build", () => {
  const { base, root, snap } = fixture();
  install(snap, { root, sha: SHA, now: NOW });
  put(join(root, "src/progetti/intrusa.md"), "---\ntitle: intrusa\n---\n");
  assert.deepEqual(check({ root }), ["src/progetti/intrusa.md: pagina progetto generata estranea allo snapshot (reinstallare lo snapshot)"]);
  rmSync(base, { recursive: true, force: true });
});
