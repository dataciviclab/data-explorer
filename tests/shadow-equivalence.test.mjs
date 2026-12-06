/**
 * Test per scripts/shadow-equivalence.mjs — equivalenza in ombra (U-02, P3).
 *
 * Fixture minime e sintetiche: un build da snapshot (A) e un deploy (B) dello
 * stesso commit, costruiti in una cartella temporanea. Nessuna rete.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { OUTCOMES, classify, compare, logical, outline, pageText, series, shape } from "../scripts/shadow-equivalence.mjs";

const SHA = "5fc41da613a758b06a0ad7cd4081b2b59f6b439e";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, "utf-8");
}

function page({ title = "Farmacie", date, snapshot = false, extra = "", aggiornamento = date, ofFooter = "" }) {
  const block = snapshot
    ? `<br><span class="dcl-foot-snapshot">Snapshot dei dati <a href="https://github.com/x/tree/${SHA}" target="_blank" rel="noopener noreferrer" title="${SHA}" aria-label="Snapshot dei dati ${SHA.slice(0, 7)} (si apre in una nuova scheda)">${SHA.slice(0, 7)}</a></span>`
    : "";
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${snapshot ? `<meta name="dcl:snapshot" content="${SHA}">` : ""}</head><body>
<script type="module">registerFile("../data/farmacie.json", {"name":"../data/farmacie.json","path":"../_file/data/farmacie.aaaaaaaa.json","lastModified":1,"size":1});</script>
<nav><a href="/catalogo">Catalogo</a></nav><main><h1>${title}</h1><section id="metadati"><dl><dt>Aggiornamento</dt><dd>${aggiornamento}</dd></dl></section>
<p>Testo editoriale.</p>${extra}</main>
<footer><div>Catalogo aggiornato al ${date} · Codice, metodi e standard aperti${block}</div>${ofFooter}</footer></body></html>`;
}

/** A e B con un loader, il catalogo e un file versionato; B ha un catalogo più recente. */
function fixture({ dataA = [{ regione: "Lazio", n: 3 }], dataB = dataA, catalogB = "2026-12-06T06:06:11" } = {}) {
  const base = mkdtempSync(join(tmpdir(), "p3-"));
  const a = join(base, "a");
  const b = join(base, "b");
  const repo = join(base, "repo");
  const catalogA = { updated_at: "2026-12-05T19:57:10", datasets: [{ slug: "farmacie", n: 1 }] };
  const farmaciaA = JSON.stringify(dataA);
  const catalogTextA = JSON.stringify(catalogA);
  const team = JSON.stringify([{ nome: "Lab" }]);
  put(join(a, "dataset/farmacie.html"), page({ date: "2026-12-05", snapshot: true }));
  put(join(b, "dataset/farmacie.html"), page({ date: catalogB.slice(0, 10) }));
  put(join(a, "_file/data/farmacie.aaaaaaaa.json"), farmaciaA);
  put(join(b, "_file/data/farmacie.bbbbbbbb.json"), JSON.stringify(dataB));
  put(join(a, "_file/data/catalog.11111111.json"), catalogTextA);
  put(join(b, "_file/data/catalog.22222222.json"), JSON.stringify({ ...catalogA, updated_at: catalogB }));
  put(join(a, "_file/data/team.33333333.json"), team);
  put(join(b, "_file/data/team.33333333.json"), team);
  put(join(a, "_snapshot.json"), JSON.stringify({ sha: SHA }));
  put(join(b, "CNAME"), "explorer.example.org");
  put(join(repo, "src/data/team.json"), team);
  put(join(repo, "src/data/farmacie.json.py"), 'SLUG = "farmacie"\n');
  const index = {
    snapshot_id: "2026-12-05T20:16:52Z-1",
    files: [
      { path: "data/farmacie.json", sha256: sha256(farmaciaA), source_updated_at: "2026-11-26T10:09:46Z" },
      { path: "data/catalog.json", sha256: sha256(catalogTextA), source_updated_at: "2026-12-05T19:57:10" },
    ],
  };
  const registry = { datasets: { sanita: [{ slug: "farmacie", url_slug: "farmacie", last_run: { at: "2026-11-26T10:09:46Z" } }] } };
  return { base, a, b, repo, index, registry };
}

function run(fx, extra = {}) {
  return compare({ snapshotDist: fx.a, deployDist: fx.b, index: fx.index, repo: fx.repo, registryDeploy: fx.registry, ...extra });
}

test("PASS: stesse pagine, solo le differenze ammesse R-T1/R-T2/R-T3, dati integri", () => {
  const fx = fixture();
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.PASS, report.differences.join("\n"));
  assert.deepEqual(report.classes, { D0: 2, D1: 0, D2: 0, D3: 1 });
  assert.deepEqual(report.explained.map((e) => e.file), ["_file/data/catalog.json"]);
  rmSync(fx.base, { recursive: true, force: true });
});

test("inventario: una pagina in più è FAIL; _snapshot.json e CNAME sono le sole eccezioni", () => {
  const fx = fixture();
  put(join(fx.a, "dataset/nuova.html"), page({ date: "2026-12-05", snapshot: true }));
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.deepEqual(report.differences, ["inventario: solo in A: dataset/nuova.html"]);
  rmSync(fx.base, { recursive: true, force: true });
});

test("struttura: un titolo diverso è FAIL", () => {
  const fx = fixture();
  put(join(fx.b, "dataset/farmacie.html"), page({ title: "Farmacie italiane", date: "2026-12-06" }));
  const report = run(fx);
  assert.equal(report.levels.struttura, "FAIL");
  assert.match(report.differences.join("\n"), /struttura: dataset\/farmacie\.html: h1:Farmacie ≠ h1:Farmacie italiane/);
  rmSync(fx.base, { recursive: true, force: true });
});

test("R-T1: la data del footer deve essere quella del catalogo dello stesso build", () => {
  const fx = fixture();
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-04" }).replace("<dd>2026-12-04</dd>", "<dd>2026-12-06</dd>"));
  const report = run(fx);
  assert.equal(report.levels.testo, "FAIL");
  assert.match(report.differences.join("\n"), /Catalogo aggiornato al 2026-12-04/);
  rmSync(fx.base, { recursive: true, force: true });
});

test("R-T2: il blocco dello snapshot è ammesso solo in A e solo con lo SHA installato", () => {
  const other = fixture();
  put(join(other.a, "_snapshot.json"), JSON.stringify({ sha: "f".repeat(40) }));
  assert.equal(run(other).levels.testo, "FAIL", "SHA del blocco diverso da quello installato");
  rmSync(other.base, { recursive: true, force: true });

  const inB = fixture();
  put(join(inB.b, "dataset/farmacie.html"), page({ date: "2026-12-06", snapshot: true }));
  assert.equal(run(inB).levels.testo, "FAIL", "blocco presente anche nel deploy");
  rmSync(inB.base, { recursive: true, force: true });
});

test("R-T3: il metadato Aggiornamento deve valere la data del catalogo; il testo editoriale no", () => {
  const fx = fixture();
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", aggiornamento: "2026-11-30" }));
  assert.equal(run(fx).levels.testo, "FAIL");
  rmSync(fx.base, { recursive: true, force: true });

  const editorial = fixture();
  put(join(editorial.b, "dataset/farmacie.html"), page({ date: "2026-12-06", extra: "<p><strong>Aggiornamento</strong>: dati parziali</p>" }));
  assert.equal(run(editorial).levels.testo, "FAIL", "«Aggiornamento» editoriale non rientra nella regola");
  rmSync(editorial.base, { recursive: true, force: true });
});

test("il footer di Observable Framework (ora del build) è l'eccezione di §9", () => {
  const fx = fixture();
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", ofFooter: '<a title="2026-12-06T09:05:34.000">6 dic 2026</a>' }));
  assert.equal(run(fx).outcome, OUTCOMES.PASS);
  rmSync(fx.base, { recursive: true, force: true });
});

test("integrità: un file dati diverso dall'indice o dal file versionato è FAIL", () => {
  const fx = fixture();
  fx.index.files[0].sha256 = "0".repeat(64);
  put(join(fx.repo, "src/data/team.json"), "[]");
  const report = run(fx);
  assert.equal(report.levels.integrita, "FAIL");
  assert.deepEqual(report.differences.filter((d) => d.startsWith("integrità")), [
    "integrità: _file/data/farmacie.json diverso dall'indice dello snapshot",
    "integrità: _file/data/team.json diverso dal file versionato",
  ]);
  rmSync(fx.base, { recursive: true, force: true });
});

test("dati: ordine (D1) e precisione (D2) sono non determinismo segnalato, non FAIL", () => {
  const order = fixture({ dataA: [{ r: "A", n: 1 }, { r: "B", n: 1 }], dataB: [{ r: "B", n: 1 }, { r: "A", n: 1 }] });
  const r1 = run(order);
  assert.equal(r1.outcome, OUTCOMES.PASS);
  assert.deepEqual(r1.nondeterminism, [{ file: "_file/data/farmacie.json", class: "D1" }]);
  rmSync(order.base, { recursive: true, force: true });

  const precision = fixture({ dataA: [{ q: 0.008535500000000001 }], dataB: [{ q: 0.0085355 }] });
  assert.deepEqual(run(precision).nondeterminism, [{ file: "_file/data/farmacie.json", class: "D2" }]);
  rmSync(precision.base, { recursive: true, force: true });
});

test("dati: D3 di un loader è ammesso solo se i dataset letti hanno un'altra ultima esecuzione", () => {
  const same = fixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] });
  const r1 = run(same);
  assert.equal(r1.outcome, OUTCOMES.FAIL);
  assert.match(r1.differences.join("\n"), /D3 non spiegato \(stessa ultima esecuzione/);
  rmSync(same.base, { recursive: true, force: true });

  const updated = fixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] });
  updated.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
  const r2 = run(updated);
  assert.equal(r2.outcome, OUTCOMES.PASS);
  assert.match(r2.explained.find((e) => e.file === "_file/data/farmacie.json").why, /dati aggiornati tra i due build/);
  rmSync(updated.base, { recursive: true, force: true });

  const cached = fixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] });
  const r3 = run(cached, { deployLoaders: { farmacie: "stale" } });
  assert.equal(r3.outcome, OUTCOMES.PASS);
  assert.deepEqual(r3.explained.find((e) => e.file === "_file/data/farmacie.json").cache, true);
  assert.equal(run(cached, { deployLoaders: { farmacie: "fresh" } }).outcome, OUTCOMES.FAIL, "rigenerato nel deploy: va spiegato col registry");
  rmSync(cached.base, { recursive: true, force: true });

  const noRegistry = fixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] });
  assert.equal(run(noRegistry, { registryDeploy: null }).outcome, OUTCOMES.FAIL);
  rmSync(noRegistry.base, { recursive: true, force: true });
});

test("dati: una forma JSON diversa è FAIL anche se spiegabile", () => {
  const fx = fixture({ dataA: [{ n: 3 }], dataB: [{ n: "3" }] });
  fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /forma JSON diversa/);
  rmSync(fx.base, { recursive: true, force: true });
});

test("metadati: diversi oltre generated_at/updated_at sono FAIL", () => {
  const fx = fixture();
  put(join(fx.b, "_file/data/catalog.22222222.json"), JSON.stringify({ updated_at: "2026-12-06T06:06:11", datasets: [{ slug: "farmacie", n: 2 }] }));
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /catalog\.json: D3 non spiegato \(metadato diverso/);
  rmSync(fx.base, { recursive: true, force: true });
});

test("INCONCLUSIVO: causa esterna sospende, causa nostra azzera, mai verde", () => {
  const fx = fixture();
  assert.equal(run(fx, { deployStatus: "scaduto" }).outcome, OUTCOMES.EXTERNAL);
  assert.equal(run(fx, { deployStatus: "deploy-fallito" }).outcome, OUTCOMES.EXTERNAL);
  assert.equal(run(fx, { deployStatus: "commit-diverso" }).outcome, OUTCOMES.INTERNAL);
  assert.equal(run(fx, { deployStatus: "errore-job" }).outcome, OUTCOMES.INTERNAL);
  assert.equal(run(fx, { deployStatus: "boh" }).outcome, OUTCOMES.INTERNAL);
  assert.equal(run(fx, { deployDist: join(fx.base, "assente") }).outcome, OUTCOMES.INTERNAL);
  rmSync(fx.base, { recursive: true, force: true });
});

test("serie: «X verdi, N sospese, K pendenti» e regole di azzeramento", () => {
  const day = (d) => `2026-12-${String(d).padStart(2, "0")}T05:00:00Z`;
  const green = (id, d) => ({ id, date: day(d), technical: OUTCOMES.PASS, p5: "verde" });
  const runs = [
    green("r1", 8), green("r2", 9),
    { id: "r3", date: day(10), technical: OUTCOMES.EXTERNAL, p5: "verde" },
    green("r4", 11), green("r5", 12), green("r6", 13), green("r7", 14),
    { id: "r8", date: day(15), technical: OUTCOMES.PASS, p5: "pendente" },
  ];
  const partial = series(runs);
  assert.equal(partial.label, "6 verdi, 1 sospese, 1 pendenti");
  assert.equal(partial.complete, false);
  const done = series([...runs.slice(0, 7), green("r8", 15)]);
  assert.equal(done.label, "7 verdi, 1 sospese, 0 pendenti");
  assert.equal(done.complete, true);

  assert.equal(series([...runs.slice(0, 2), { id: "x", date: day(10), technical: OUTCOMES.FAIL, p5: "verde" }]).label,
    "0 verdi, 0 sospese, 0 pendenti", "un FAIL azzera");
  assert.equal(series([green("a", 8), { id: "b", date: day(9), technical: OUTCOMES.PASS, p5: "oltre-soglia" }]).green, 0,
    "P5 oltre soglia azzera");
  const stopped = series([green("a", 8), { id: "b", date: day(9), technical: OUTCOMES.EXTERNAL },
    { id: "c", date: day(10), technical: "SOSPESA-fonte" }]);
  assert.equal(stopped.stopped, true, "due sospese di fila fermano la serie");
  const late = series(Array.from({ length: 7 }, (_, i) => green(`g${i}`, 1 + i * 2)));
  assert.equal(late.withinWindow, false, "sette verdi oltre 10 giorni");
  assert.equal(late.complete, false);
});

test("primitive: nomi logici, schema della pagina, testo e classi", () => {
  assert.equal(logical("_file/data/farmacie.2721c7a1.json"), "_file/data/farmacie.json");
  assert.equal(logical("_import/style.d9087b24.css"), "_import/style.css");
  assert.equal(logical("dataset/farmacie.html"), "dataset/farmacie.html");
  const o = outline(page({ date: "2026-12-05" }));
  assert.deepEqual(o.files, ["../data/farmacie.json"]);
  assert.ok(o.items.includes("h1:Farmacie") && o.items.includes("section#metadati") && o.items.includes("a:/catalogo"));
  const text = pageText(page({ date: "2026-12-05", snapshot: true }), { catalogDate: "2026-12-05", snapshotSha: SHA });
  assert.ok(text.includes("Catalogo aggiornato al «R-T1» · Codice, metodi e standard aperti"));
  assert.ok(!text.some((line) => line.includes("Snapshot dei dati")));
  assert.equal(classify([1, 2], [2, 1]), "D1");
  assert.equal(classify([{ a: 0.1 + 0.2 }], [{ a: 0.3 }]), "D2");
  assert.equal(classify([1], [2]), "D3");
  assert.deepEqual(shape([{ a: 1 }, { a: 2 }]), ["list", { a: "number" }]);
});
