/**
 * Test per scripts/snapshot-site.mjs — il sito installa uno snapshot (U-02, R-01).
 *
 * Contratto: si installa solo uno snapshot completo e integro rispetto al
 * checkout del sito; nessun ripiego; lo SHA installato finisce nell'output.
 */
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  PLACEHOLDERS, check, expectedFiles, install, sourceUpdatedAt, staleSources, stamp, trackedTimes, verifyLastModified, verifySnapshot, withSnapshotMeta,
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
  commitAll(root);
  return { base, root, snap, index };
}

/** Ora del commit dei checkout di prova (2026-12-05T19:04:35Z). */
const HEAD_SECONDS = 1796497475;

function git(cwd, args, seconds = HEAD_SECONDS) {
  return execFileSync("git", args, {
    cwd, encoding: "utf-8", stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, GIT_AUTHOR_DATE: `@${seconds} +0000`, GIT_COMMITTER_DATE: `@${seconds} +0000` },
  });
}

/** Il checkout del sito è un repository git con un commit (come in CI). */
function commitAll(root, { message = "sito", seconds = HEAD_SECONDS } = {}) {
  if (!existsSync(join(root, ".git"))) {
    git(root, ["init", "-q"]);
    git(root, ["config", "user.name", "test"]);
    git(root, ["config", "user.email", "test@example.org"]);
    git(root, ["config", "core.autocrlf", "false"]);
  }
  git(root, ["add", "-A"]);
  git(root, ["commit", "-q", "--allow-empty", "-m", message], seconds);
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

test("solo i metadati dell'Osservatorio possono mancare: segnaposto dichiarato, poi il file vero", () => {
  assert.deepEqual(Object.keys(PLACEHOLDERS), ["data/osservatorio.json"]);
  const { base, root, snap } = fixture();
  put(join(root, "src/data/osservatorio.json.py"), "");
  commitAll(root);
  const { errors, warnings } = install(snap, { root, sha: SHA });
  assert.deepEqual(errors, []);
  assert.ok(warnings.some((w) => /osservatorio\.json assente dallo snapshot/.test(w)));
  const file = join(root, "src/data/osservatorio.json");
  assert.deepEqual(JSON.parse(readFileSync(file, "utf-8")), PLACEHOLDERS["data/osservatorio.json"]);
  assert.deepEqual(check({ root }), []);
  // Un segnaposto modificato dopo l'installazione ferma il build come ogni artefatto.
  put(file, "{}");
  assert.ok(check({ root }).some((e) => /osservatorio\.json modificato/.test(e)));
  rmSync(base, { recursive: true, force: true });

  // Presente nello snapshot: si installa quello, verificato come gli altri.
  const real = fixture({ loaders: ["catalog", "farmacie", "osservatorio"] });
  const done = install(real.snap, { root: real.root, sha: SHA });
  assert.deepEqual(done.errors, []);
  assert.ok(!(done.warnings ?? []).some((w) => /osservatorio/.test(w)));
  assert.deepEqual(JSON.parse(readFileSync(join(real.root, "src/data/osservatorio.json"), "utf-8")), [{ name: "osservatorio" }]);
  put(join(real.snap, "data/osservatorio.json"), "{}");
  assert.ok(verifySnapshot(real.snap, { root: real.root, sha: SHA }).some((e) => /^checksum: .*osservatorio/.test(e)));
  rmSync(real.base, { recursive: true, force: true });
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

// --- R-01: date di modifica deterministiche dei file versionati -------------
// Run 47564988785: 21 pagine diverse tra `site` e `broken-loader` perché
// quattro file versionati (es. src/data/regioni.topojson) avevano l'ora del
// checkout di ciascun job. Accordo in platform-prototype#4.

const PRODUCED_MS = Date.parse("2026-12-04T04:00:00Z");
const CHECKOUT_A = 1796502130; // ora del checkout del job `site`
const CHECKOUT_B = 1796502190; // checkout di un altro job, un minuto dopo

/** Fixture con file versionati usati come FileAttachment, dentro e fuori da `src/`. */
function trackedFixture() {
  const fx = fixture();
  put(join(fx.root, "src/data/regioni.topojson"), "{\"type\":\"Topology\"}");
  put(join(fx.root, "src/chi-siamo.md"), "# Chi siamo\n");
  put(join(fx.root, "assets/fuori-da-src.geojson"), "{\"type\":\"FeatureCollection\"}");
  commitAll(fx.root, { message: "file versionati" });
  return fx;
}

function touchAll(root, seconds, rels) {
  for (const rel of rels) utimesSync(join(root, rel), seconds, seconds);
}

const VERSIONED = ["src/data/regioni.topojson", "src/chi-siamo.md", "assets/fuori-da-src.geojson", "src/data/farmacie.json.py"];

test("install: file versionati all'ora del commit HEAD, anche fuori da src/; artefatti a produced_at", () => {
  const { base, root, snap } = trackedFixture();
  touchAll(root, CHECKOUT_A, VERSIONED);
  const { errors, installed } = install(snap, { root, sha: SHA, now: NOW });
  assert.deepEqual(errors, []);
  for (const rel of VERSIONED) assert.equal(statSync(join(root, rel)).mtimeMs, HEAD_SECONDS * 1000, rel);
  for (const rel of ["src/data/farmacie.json", "src/data/cards.json", "src/data/projects.json", "src/progetti/open-inps.md"]) {
    assert.equal(statSync(join(root, rel)).mtimeMs, PRODUCED_MS, rel);
  }
  assert.deepEqual(installed.tracked, { mtime_ms: HEAD_SECONDS * 1000, source: "git HEAD", files: 6 });
  assert.ok(installed.artifacts.every((a) => a.mtime_ms === PRODUCED_MS && a.produced_at === "2026-12-04T04:00:00Z"));
  rmSync(base, { recursive: true, force: true });
});

test("install: stesso commit, checkout in momenti diversi ⇒ stesse date (R-01)", () => {
  const { base, root, snap } = trackedFixture();
  const dates = [];
  for (const checkout of [CHECKOUT_A, CHECKOUT_B]) {
    touchAll(root, checkout, VERSIONED);
    assert.deepEqual(install(snap, { root, sha: SHA, now: NOW }).errors, []);
    dates.push([...VERSIONED, "src/data/farmacie.json"].map((rel) => statSync(join(root, rel)).mtimeMs));
  }
  assert.deepEqual(dates[0], dates[1]);
  rmSync(base, { recursive: true, force: true });
});

test("install: checkout shallow (--depth 1) usa l'ora di HEAD, non quella dell'ultima modifica del file", () => {
  const { base, root, snap } = trackedFixture();
  const later = HEAD_SECONDS + 86400;
  put(join(root, "README.md"), "un commit successivo che non tocca i dati\n");
  commitAll(root, { message: "secondo commit", seconds: later });
  const shallow = join(base, "shallow");
  execFileSync("git", ["clone", "-q", "--depth", "1", pathToFileURL(root).href, shallow], { stdio: "ignore" });
  assert.equal(execFileSync("git", ["rev-parse", "--is-shallow-repository"], { cwd: shallow, encoding: "utf-8" }).trim(), "true");
  const { errors, installed } = install(snap, { root: shallow, sha: SHA, now: NOW });
  assert.deepEqual(errors, []);
  assert.equal(installed.tracked.mtime_ms, later * 1000);
  assert.equal(statSync(join(shallow, "src/data/regioni.topojson")).mtimeMs, later * 1000);
  assert.equal(statSync(join(shallow, "src/data/farmacie.json")).mtimeMs, PRODUCED_MS);
  rmSync(base, { recursive: true, force: true });
});

test("install senza .git: fail-closed senza --mtime, nessun file toccato", () => {
  const { base, root, snap } = trackedFixture();
  rmSync(join(root, ".git"), { recursive: true, force: true });
  touchAll(root, CHECKOUT_A, VERSIONED);
  const { errors } = install(snap, { root, sha: SHA, now: NOW });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /non è un checkout git: indicare la data dei file versionati con --mtime <epoch>/);
  assert.ok(!existsSync(join(root, "src/data/farmacie.json")), "nessuna installazione");
  assert.ok(!existsSync(join(root, ".snapshot/installed.json")));
  assert.equal(statSync(join(root, "src/data/regioni.topojson")).mtimeMs, CHECKOUT_A * 1000);
  rmSync(base, { recursive: true, force: true });
});

test("install senza .git con --mtime: file del checkout a --mtime, artefatti a produced_at", () => {
  const { base, root, snap } = trackedFixture();
  rmSync(join(root, ".git"), { recursive: true, force: true });
  put(join(root, "node_modules/pkg/index.js"), "");
  utimesSync(join(root, "node_modules/pkg/index.js"), CHECKOUT_A, CHECKOUT_A);
  const mtime = 1796400000;
  const { errors, installed } = install(snap, { root, sha: SHA, now: NOW, mtime });
  assert.deepEqual(errors, []);
  for (const rel of VERSIONED) assert.equal(statSync(join(root, rel)).mtimeMs, mtime * 1000, rel);
  assert.equal(statSync(join(root, "src/data/farmacie.json")).mtimeMs, PRODUCED_MS);
  assert.equal(statSync(join(root, "node_modules/pkg/index.js")).mtimeMs, CHECKOUT_A * 1000, "node_modules non è del sito");
  assert.equal(installed.tracked.source, "--mtime");
  assert.deepEqual(check({ root }), [], "integrità degli artefatti preservata");
  rmSync(base, { recursive: true, force: true });
});

test("--mtime non valido: errore prima di qualunque modifica", () => {
  const { base, root, snap } = trackedFixture();
  for (const mtime of [0, -1, 1.5, "domani"]) {
    const { errors } = install(snap, { root, sha: SHA, now: NOW, mtime });
    assert.match(errors[0], /--mtime .* non valido/);
  }
  assert.ok(!existsSync(join(root, "src/data/farmacie.json")));
  assert.deepEqual(trackedTimes(root).errors, []);
  rmSync(base, { recursive: true, force: true });
});

test("install con date deterministiche preserva l'integrità degli artefatti (sha256, check)", () => {
  const { base, root, snap, index } = trackedFixture();
  const { errors, installed } = install(snap, { root, sha: SHA, now: NOW });
  assert.deepEqual(errors, []);
  for (const entry of index.files) {
    const rel = installed.artifacts.find((a) => a.sha256 === entry.sha256 && a.bytes === entry.bytes).path;
    assert.equal(createHash("sha256").update(readFileSync(join(root, rel))).digest("hex"), entry.sha256, rel);
  }
  assert.deepEqual(check({ root }), []);
  rmSync(base, { recursive: true, force: true });
});

/** Output di Framework con i `registerFile` indicati (nome → lastModified). */
function page(files) {
  const calls = Object.entries(files)
    .map(([name, lastModified]) => `registerFile(${JSON.stringify(name)}, ${JSON.stringify({ name, mimeType: "application/json", path: `./_file/${name}`, lastModified, size: 1 })});`)
    .join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body><script type="module">\n${calls}\n</script></body></html>`;
}

test("verifyLastModified: solo l'insieme ammesso esplicito, produced_at ∪ commit HEAD", () => {
  const { base, root, snap } = trackedFixture();
  const { installed } = install(snap, { root, sha: SHA, now: NOW });
  const dist = join(base, "dist");
  put(join(dist, "index.html"), page({ "./data/farmacie.json": PRODUCED_MS, "./data/regioni.topojson": HEAD_SECONDS * 1000 }));
  put(join(dist, "_npm/lib/index.js"), `registerFile("x", {"lastModified":${CHECKOUT_A * 1000}})`);
  assert.deepEqual(verifyLastModified(dist, installed), [], "date ammesse; _npm escluso perché non è output del sito");

  // L'ora di un checkout: è esattamente il difetto del run 47564988785.
  put(join(dist, "dataset/farmacie.html"), page({ "../data/regioni.topojson": CHECKOUT_A * 1000 }));
  // Un valore non nullo ma estraneo, e un file registrato senza data.
  put(join(dist, "_import/mappa.js"), `registerFile("./nuovo.json", {"name":"./nuovo.json","lastModified":${HEAD_SECONDS * 1000 + 1}})`);
  put(join(dist, "schede/x.html"), page({ "../data/senza-data.json": undefined }));
  const errors = verifyLastModified(dist, installed);
  assert.equal(errors.length, 3);
  assert.match(errors.join("\n"), /dataset\/farmacie\.html: lastModified 1796502130000 di \.\.\/data\/regioni\.topojson fuori dall'insieme ammesso/);
  assert.match(errors.join("\n"), /_import\/mappa\.js: lastModified 1796497475001 di \.\/nuovo\.json/);
  assert.match(errors.join("\n"), /schede\/x\.html: lastModified undefined di \.\.\/data\/senza-data\.json/);
  rmSync(base, { recursive: true, force: true });
});

test("stamp si ferma se l'output contiene un lastModified non deterministico", () => {
  const { base, root, snap } = trackedFixture();
  install(snap, { root, sha: SHA, now: NOW });
  const dist = join(base, "dist");
  put(join(dist, "chi-siamo.html"), page({ "./data/team.json": CHECKOUT_B * 1000 }));
  assert.throws(() => stamp(dist, { root }), /lastModified non deterministici \(R-01\): chi-siamo\.html: lastModified 1796502190000/);
  assert.ok(!existsSync(join(dist, "_snapshot.json")), "niente pubblicazione");
  put(join(dist, "chi-siamo.html"), page({ "./data/team.json": HEAD_SECONDS * 1000 }));
  assert.equal(stamp(dist, { root }).sha, SHA);
  rmSync(base, { recursive: true, force: true });
});

test("stamp: un installed.json senza date ammesse (installazione precedente al fix) va reinstallato", () => {
  const { base, root, snap } = trackedFixture();
  install(snap, { root, sha: SHA, now: NOW });
  const file = join(root, ".snapshot/installed.json");
  const { tracked, ...old } = JSON.parse(readFileSync(file, "utf-8"));
  assert.ok(tracked);
  writeFileSync(file, JSON.stringify(old));
  mkdirSync(join(base, "dist"));
  assert.throws(() => stamp(join(base, "dist"), { root }), /senza le date ammesse .*reinstallare lo snapshot/);
  rmSync(base, { recursive: true, force: true });
});
