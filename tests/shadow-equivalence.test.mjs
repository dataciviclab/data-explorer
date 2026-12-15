/**
 * Test per scripts/shadow-equivalence.mjs — equivalenza in ombra (U-02, P3).
 *
 * Fixture minime e sintetiche, con il markup reale della shell (footer
 * `dcl-foot-meta`, blocco `dcl-foot-snapshot`, riquadro dei metadati): un build
 * da snapshot (A) e un deploy (B) dello stesso commit in una cartella
 * temporanea. Nessuna rete.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import {
  OTHER_RUN, OUTCOMES, artifactState, classify, compare, deployLoaders, deployRun, instant, logical, normalizeHtml, outline,
  pageText, precision, registryAttribution, sameInstant, series, shape, summaryMarkdown, suspensionKey,
  EXTERNAL_CAUSES,
} from "../scripts/shadow-equivalence.mjs";

const SHA = "5fc41da613a758b06a0ad7cd4081b2b59f6b439e";
const CATALOG_A = "2026-12-05T19:57:10.835487";
const CATALOG_B = "2026-12-06T06:06:11.290842";
const sha256 = (text) => createHash("sha256").update(text).digest("hex");

function put(file, text) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text, "utf-8");
}

const snapshotBlock = (sha = SHA) => `<br><span class="dcl-foot-snapshot">Snapshot dei dati <a href="https://github.com/dataciviclab/data-explorer/tree/${sha}" target="_blank" rel="noopener noreferrer" title="${sha}" aria-label="Snapshot dei dati ${sha.slice(0, 7)} (si apre in una nuova scheda)">${sha.slice(0, 7)}</a></span>`;

/** Pagina con il markup reale di shell.mjs e frames.mjs. */
function page({ title = "Farmacie", date, snapshot = false, aggiornamento = date, extra = "", ofFooter = "" }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8">${snapshot ? `<meta name="dcl:snapshot" content="${SHA}">` : ""}</head><body>
<script type="module">registerFile("../data/farmacie.json", {"name":"../data/farmacie.json","path":"../_file/data/farmacie.aaaaaaaa.json","lastModified":1,"size":1});</script>
<nav><a href="/catalogo">Catalogo</a></nav><main><h1>${title}</h1><section id="metadati"><dl><div><dt>Stato</dt><dd>Pubblicato in Explorer</dd></div><div><dt>Aggiornamento</dt><dd class="is-mono">${aggiornamento}</dd></div></dl></section>
<p>Testo editoriale.</p>${extra}</main>
<div class="dcl-footer"><p class="dcl-foot-meta">Catalogo aggiornato al ${date} · Codice, metodi e standard aperti${snapshot === true ? snapshotBlock() : snapshot || ""}</p></div>
<footer id="observablehq-footer">${ofFooter}</footer></body></html>`;
}

/** A e B con un loader, il catalogo e un file versionato; B ha un catalogo più recente. */
function fixture({ dataA = [{ regione: "Lazio", n: 3 }], dataB = dataA } = {}) {
  const base = mkdtempSync(join(tmpdir(), "p3-"));
  const a = join(base, "a");
  const b = join(base, "b");
  const repo = join(base, "repo");
  const catalogA = { updated_at: CATALOG_A, datasets: [{ slug: "farmacie", n: 1 }] };
  const farmaciaA = JSON.stringify(dataA);
  const catalogTextA = JSON.stringify(catalogA);
  const team = JSON.stringify([{ nome: "Lab" }]);
  put(join(a, "dataset/farmacie.html"), page({ date: CATALOG_A.slice(0, 10), snapshot: true }));
  put(join(b, "dataset/farmacie.html"), page({ date: CATALOG_B.slice(0, 10) }));
  put(join(a, "_file/data/farmacie.aaaaaaaa.json"), farmaciaA);
  put(join(b, "_file/data/farmacie.bbbbbbbb.json"), JSON.stringify(dataB));
  put(join(a, "_file/data/catalog.11111111.json"), catalogTextA);
  put(join(b, "_file/data/catalog.22222222.json"), JSON.stringify({ ...catalogA, updated_at: CATALOG_B }));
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
      { path: "data/catalog.json", sha256: sha256(catalogTextA), source_updated_at: CATALOG_A },
    ],
  };
  // Registry del deploy: stesso generated_at del catalogo B (attribuzione verificata).
  const registry = { generated_at: CATALOG_B, datasets: { sanita: [{ slug: "farmacie", url_slug: "farmacie", last_run: { at: "2026-11-26T10:09:46Z" } }] } };
  return { base, a, b, repo, index, registry };
}

function run(fx, extra = {}) {
  return compare({ snapshotDist: fx.a, deployDist: fx.b, index: fx.index, repo: fx.repo, registryDeploy: fx.registry, ...extra });
}

function withFixture(options, body) {
  const fx = fixture(options);
  try {
    body(fx);
  } finally {
    rmSync(fx.base, { recursive: true, force: true });
  }
}

// ── Livelli 1–4 ─────────────────────────────────────────────────────────────

test("PASS: stesse pagine, solo le differenze ammesse, dati integri", () => withFixture({}, (fx) => {
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.PASS, report.differences.join("\n"));
  assert.deepEqual(report.classes, { D0: 2, D1: 0, D2: 0, D3: 1 });
  assert.deepEqual(report.explained.map((e) => e.file), ["_file/data/catalog.json"]);
  assert.equal(report.registry_attribution.verified, true);
}));

test("inventario: una pagina in più è FAIL; _snapshot.json e CNAME sono le sole eccezioni", () => withFixture({}, (fx) => {
  put(join(fx.a, "dataset/nuova.html"), page({ date: "2026-12-05", snapshot: true }));
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.deepEqual(report.differences, ["inventario: solo in A: dataset/nuova.html"]);
}));

test("struttura: un titolo diverso è FAIL", () => withFixture({}, (fx) => {
  put(join(fx.b, "dataset/farmacie.html"), page({ title: "Farmacie italiane", date: "2026-12-06" }));
  const report = run(fx);
  assert.equal(report.levels.struttura, "FAIL");
  assert.match(report.differences.join("\n"), /struttura: dataset\/farmacie\.html: h1:Farmacie ≠ h1:Farmacie italiane/);
}));

test("integrità: un file dati diverso dall'indice o dal file versionato è FAIL", () => withFixture({}, (fx) => {
  fx.index.files[0].sha256 = "0".repeat(64);
  put(join(fx.repo, "src/data/team.json"), "[]");
  const report = run(fx);
  assert.equal(report.levels.integrita, "FAIL");
  assert.deepEqual(report.differences.filter((d) => d.startsWith("integrità")), [
    "integrità: _file/data/farmacie.json diverso dall'indice dello snapshot",
    "integrità: _file/data/team.json diverso dal file versionato",
  ]);
}));

// ── Livello 3: regole puntuali, solo negli elementi previsti ────────────────

test("R-T1: la data del footer deve essere quella del catalogo dello stesso build", () => withFixture({}, (fx) => {
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-04", aggiornamento: "2026-12-06" }));
  const report = run(fx);
  assert.equal(report.levels.testo, "FAIL");
  assert.match(report.differences.join("\n"), /Catalogo aggiornato al 2026-12-04/);
}));

test("R-T1 negativo: la stessa frase fuori dal footer dcl-foot-meta non viene normalizzata", () => withFixture({}, (fx) => {
  put(join(fx.a, "dataset/farmacie.html"), page({ date: "2026-12-05", snapshot: true, extra: "<p>Catalogo aggiornato al 2026-12-05 · Codice, metodi e standard aperti</p>" }));
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", extra: "<p>Catalogo aggiornato al 2026-12-06 · Codice, metodi e standard aperti</p>" }));
  assert.equal(run(fx).levels.testo, "FAIL");
}));

test("R-T2: il blocco dello snapshot è ammesso solo in A, solo con lo SHA installato e nella forma esatta", () => {
  withFixture({}, (fx) => {
    put(join(fx.a, "_snapshot.json"), JSON.stringify({ sha: "f".repeat(40) }));
    assert.equal(run(fx).levels.testo, "FAIL", "SHA del blocco diverso da quello installato");
  });
  withFixture({}, (fx) => {
    put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", snapshot: true }));
    assert.equal(run(fx).levels.testo, "FAIL", "blocco presente anche nel deploy");
  });
  withFixture({}, (fx) => {
    const altered = snapshotBlock().replace("(si apre in una nuova scheda)", "(nuova scheda)");
    put(join(fx.a, "dataset/farmacie.html"), page({ date: "2026-12-05", snapshot: altered }));
    assert.equal(run(fx).levels.testo, "FAIL", "blocco con markup diverso da shell.mjs");
  });
});

test("R-T3: il metadato Aggiornamento deve valere la data del catalogo", () => withFixture({}, (fx) => {
  put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", aggiornamento: "2026-11-30" }));
  assert.equal(run(fx).levels.testo, "FAIL");
}));

test("R-T3 negativo: «Aggiornamento» editoriale o fuori dal riquadro dei metadati non viene normalizzato", () => {
  withFixture({}, (fx) => {
    put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", extra: "<p><strong>Aggiornamento</strong>: dati parziali</p>" }));
    assert.equal(run(fx).levels.testo, "FAIL", "testo editoriale");
  });
  withFixture({}, (fx) => {
    put(join(fx.a, "dataset/farmacie.html"), page({ date: "2026-12-05", snapshot: true, extra: "<dl><dt>Aggiornamento</dt><dd>2026-12-05</dd></dl>" }));
    put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", extra: "<dl><dt>Aggiornamento</dt><dd>2026-12-06</dd></dl>" }));
    assert.equal(run(fx).levels.testo, "FAIL", "dd senza la classe del riquadro dei metadati");
  });
});

test("footer di Observable Framework: l'eccezione vale solo dentro observablehq-footer", () => {
  withFixture({}, (fx) => {
    put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", ofFooter: '<a title="2026-12-06T09:05:34.000">6 dic 2026</a>' }));
    assert.equal(run(fx).outcome, OUTCOMES.PASS);
  });
  withFixture({}, (fx) => {
    put(join(fx.b, "dataset/farmacie.html"), page({ date: "2026-12-06", extra: '<p><a title="2026-12-06T09:05:34.000">6 dic 2026</a></p>' }));
    assert.equal(run(fx).levels.testo, "FAIL", "stesso markup nel contenuto: non è il footer");
  });
});

// ── Livello 5: determinismo e attribuzione ──────────────────────────────────

test("D1/D2 tra run diverse (deploy dalla cache o sorgenti aggiornate): variazione segnalata", () => {
  withFixture({ dataA: [{ r: "A", n: 1 }, { r: "B", n: 1 }], dataB: [{ r: "B", n: 1 }, { r: "A", n: 1 }] }, (fx) => {
    const report = run(fx, { deployLoaders: { farmacie: "stale" } });
    assert.equal(report.outcome, OUTCOMES.PASS);
    assert.deepEqual(report.variations.map((v) => [v.file, v.class]), [["_file/data/farmacie.json", "D1"]]);
  });
  withFixture({ dataA: [{ q: 0.008535500000000001 }], dataB: [{ q: 0.0085355 }] }, (fx) => {
    fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.outcome, OUTCOMES.PASS);
    assert.match(report.variations[0].why, /sorgenti aggiornate/);
  });
});

test("D1/D2 con stesse sorgenti e deploy rigenerato: regressione di determinismo", () => {
  withFixture({ dataA: [{ r: "A", n: 1 }, { r: "B", n: 1 }], dataB: [{ r: "B", n: 1 }, { r: "A", n: 1 }] }, (fx) => {
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.outcome, OUTCOMES.FAIL);
    assert.match(report.differences.join("\n"), /D1 regressione di determinismo/);
  });
});

test("D1/D2 non attribuibili (stato del deploy ignoto o registry non verificato): FAIL", () => {
  withFixture({ dataA: [{ r: "A" }, { r: "B" }], dataB: [{ r: "B" }, { r: "A" }] }, (fx) => {
    assert.match(run(fx).differences.join("\n"), /D1 non attribuibile/, "senza stato dei loader del deploy");
  });
  withFixture({ dataA: [{ r: "A" }, { r: "B" }], dataB: [{ r: "B" }, { r: "A" }] }, (fx) => {
    fx.registry.generated_at = "2026-12-06T07:00:00";
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.registry_attribution.verified, false);
    assert.match(report.differences.join("\n"), /D1 non attribuibile/);
  });
});

test("D3: spiegato solo con il registry verificato e last_run diverso", () => {
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.outcome, OUTCOMES.PASS);
    assert.match(report.explained.find((e) => e.file === "_file/data/farmacie.json").why, /registry del deploy verificato/);
  });
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    // Stesso last_run, rigenerato nel deploy con valori diversi: FAIL (decisione di Gabri 7463306796).
    assert.match(run(fx, { deployLoaders: { farmacie: "fresh" } }).differences.join("\n"), /D3 regressione di determinismo/, "stesso last_run");
  });
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
    fx.registry.generated_at = "2026-12-06T07:00:00";
    assert.match(run(fx, { deployLoaders: { farmacie: "fresh" } }).differences.join("\n"), /D3 non attribuibile/, "registry non verificato");
  });
});

test("D3 da cache del deploy: spento di default, ammesso solo in ombra e marcato «dato di un'altra run»", () => withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
  const strict = run(fx, { deployLoaders: { farmacie: "stale" } });
  assert.equal(strict.outcome, OUTCOMES.FAIL);
  assert.equal(strict.inputs.accept_cache_provenance, false);
  assert.deepEqual(strict.cache.map((c) => [c.file, c.provenance]), [["_file/data/farmacie.json", OTHER_RUN]]);
  assert.match(strict.differences.join("\n"), /servito dalla cache del deploy \(dato di un'altra run\): ammesso solo in ombra/);
  const shadow = run(fx, { deployLoaders: { farmacie: "stale" }, acceptCacheProvenance: true, mode: "shadow" });
  assert.equal(shadow.outcome, OUTCOMES.PASS);
  assert.deepEqual(shadow.inputs, { snapshot: fx.index.snapshot_id, deploy_status: "ok", mode: "shadow", accept_cache_provenance: true });
  assert.deepEqual(shadow.cache.map((c) => [c.file, c.provenance]), [["_file/data/farmacie.json", OTHER_RUN]]);
  assert.match(summaryOf(shadow), /Provenienza dalla cache \*\*ammessa\*\* \(run in ombra/);
}));

// ── Decisioni di Gabri su P3 (platform-prototype#4, commento 7463306796) ────

function summaryOf(report) {
  return summaryMarkdown(report);
}

test("decisione 1: --accept-cache-provenance fuori da una run in ombra è un errore interno", () => withFixture({}, (fx) => {
  for (const mode of [null, "cutover"]) {
    const report = run(fx, { deployLoaders: { farmacie: "stale" }, acceptCacheProvenance: true, mode });
    assert.equal(report.outcome, OUTCOMES.INTERNAL);
    assert.match(report.differences[0], /solo nelle run in ombra/);
  }
}));

test("decisione 1: D3 senza evidenza [using stale] non è mai da cache, neanche in ombra", () => {
  for (const state of [null, "missing"]) {
    withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
      const report = run(fx, { deployLoaders: state ? { farmacie: state } : null, acceptCacheProvenance: true, mode: "shadow" });
      assert.equal(report.outcome, OUTCOMES.FAIL, String(state));
      assert.deepEqual(report.cache, []);
      assert.match(report.differences.join("\n"), /D3 non attribuibile \(nessuna evidenza nel log del deploy/);
    });
  }
  // Neanche il registry con sorgenti aggiornate spiega un file senza evidenza di rigenerazione.
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
    const report = run(fx, { acceptCacheProvenance: true, mode: "shadow" });
    assert.equal(report.outcome, OUTCOMES.FAIL);
    assert.deepEqual(report.explained.filter((e) => e.file === "_file/data/farmacie.json"), []);
  });
});

test("decisione 1: D3 da cache con forma JSON diversa resta FAIL anche in ombra", () => withFixture({ dataA: [{ n: 3 }], dataB: [{ n: "4" }] }, (fx) => {
  const report = run(fx, { deployLoaders: { farmacie: "stale" }, acceptCacheProvenance: true, mode: "shadow" });
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /forma JSON diversa/);
}));

test("decisione 1: file rigenerato nel deploy con valori diversi a parità di sorgenti è FAIL", () => withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
  const report = run(fx, { deployLoaders: { farmacie: "fresh" }, acceptCacheProvenance: true, mode: "shadow" });
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /D3 regressione di determinismo \(rigenerato nel deploy con valori diversi a parità di sorgenti\)/);
}));

test("decisione 1: sui file da cache il registry non si usa per spiegarli", () => withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
  fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z"; // sorgenti aggiornate
  const report = run(fx, { deployLoaders: { farmacie: "stale" } });
  assert.equal(report.outcome, OUTCOMES.FAIL, "senza --accept-cache-provenance resta FAIL");
  assert.deepEqual(report.explained.filter((e) => e.file === "_file/data/farmacie.json"), []);
  assert.equal(report.cache[0].provenance, OTHER_RUN);
}));

test("decisione 1: i loader serviti dalla cache non contano come verificati, nemmeno se identici", () => {
  withFixture({}, (fx) => {
    const cached = run(fx, { deployLoaders: { farmacie: "stale" } });
    assert.equal(cached.classes.D0, 2, "farmacie identico (D0)");
    assert.deepEqual(cached.loaders, { verified: [], from_cache: ["farmacie"], no_evidence: [] });
    assert.match(summaryOf(cached), /Loader verificati \(rigenerati nel deploy\): 0; serviti dalla cache \(dato di un'altra run, non verificati\): 1/);
    const fresh = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.deepEqual(fresh.loaders, { verified: ["farmacie"], from_cache: [], no_evidence: [] });
    assert.deepEqual(run(fx).loaders, { verified: [], from_cache: [], no_evidence: ["farmacie"] });
  });
});

test("decisione 2: D1/D2 da cache o da sorgenti aggiornate segnalati; stesse sorgenti FAIL; non attribuibile FAIL", () => {
  const rows = { dataA: [{ r: "A", n: 1 }, { r: "B", n: 1 }], dataB: [{ r: "B", n: 1 }, { r: "A", n: 1 }] };
  withFixture(rows, (fx) => {
    const cached = run(fx, { deployLoaders: { farmacie: "stale" } });
    assert.equal(cached.outcome, OUTCOMES.PASS);
    assert.equal(cached.variations[0].provenance, OTHER_RUN);
    assert.match(run(fx, { deployLoaders: { farmacie: "fresh" } }).differences.join("\n"), /D1 regressione di determinismo/);
    assert.match(run(fx).differences.join("\n"), /D1 non attribuibile/);
  });
  withFixture(rows, (fx) => {
    fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
    assert.equal(run(fx, { deployLoaders: { farmacie: "fresh" } }).outcome, OUTCOMES.PASS);
    // Sorgenti aggiornate ma nessuna evidenza di rigenerazione: il registry non basta.
    assert.match(run(fx).differences.join("\n"), /D1 non attribuibile/);
  });
});

test("decisione 3: tempi confrontati al microsecondo, senza troncare ai millisecondi", () => {
  assert.equal(instant("2026-12-05T19:57:10.835487"), instant("2026-12-05T19:57:10.835487Z"));
  assert.equal(instant("2026-12-05T19:57:10.835487"), instant("2026-12-05T19:57:10.8354870"));
  assert.equal(instant("2026-12-05T20:57:10.835487+01:00"), instant("2026-12-05T19:57:10.835487Z"));
  assert.notEqual(instant("2026-12-05T19:57:10.835487"), instant("2026-12-05T19:57:10.835"));
  assert.notEqual(instant("2026-12-05T19:57:10.835487"), instant("2026-12-05T19:57:10.835488"));
  assert.equal(instant("2026-12-05"), null);
  assert.equal(instant("2026-12-05T19:57:10.1234567891"), null, "oltre i nanosecondi: illeggibile");
  // Con Date.parse questi due coincidevano (stesso millisecondo): ora l'attribuzione non è verificata.
  assert.equal(Date.parse("2026-12-05T19:57:10.835487Z"), Date.parse("2026-12-05T19:57:10.835Z"));
  assert.equal(registryAttribution({ generated_at: "2026-12-05T19:57:10.835487" }, { updated_at: "2026-12-05T19:57:10.835" }).verified, false);
  assert.equal(registryAttribution({ generated_at: "2026-12-05T19:57:10.835487" }, { updated_at: "2026-12-05T19:57:10.835487" }).verified, true);
});

test("decisione 3: registry e catalogo letti dagli artifact grezzi; differenza di 1 µs = non verificato", () => withFixture({}, (fx) => {
  const rel = "_file/data/catalog.22222222.json";
  const raw = readFileSync(join(fx.b, rel), "utf-8");
  assert.match(raw, /"updated_at":"2026-12-06T06:06:11\.290842"/, "il catalogo del deploy porta i microsecondi");
  fx.registry.generated_at = "2026-12-06T06:06:11.290843";
  const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
  assert.equal(report.registry_attribution.verified, false);
  assert.match(report.registry_attribution.why, /290843.*290842/);
}));

test("decisione 3: last_run che differisce dallo snapshot solo nei microsecondi = sorgenti diverse", () => {
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.index.files[0].source_updated_at = "2026-11-26T10:09:46.000001";
    fx.registry.datasets.sanita[0].last_run.at = "2026-11-26T10:09:46.000002";
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.outcome, OUTCOMES.PASS);
    assert.match(report.explained.find((e) => e.file === "_file/data/farmacie.json").why, /sorgenti aggiornate/);
  });
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.index.files[0].source_updated_at = "2026-11-26T10:09:46.000002";
    fx.registry.datasets.sanita[0].last_run.at = "2026-11-26T10:09:46.000002Z";
    assert.match(run(fx, { deployLoaders: { farmacie: "fresh" } }).differences.join("\n"), /a parità di sorgenti/);
  });
});

test("decisione 4: due esterni consecutivi con id diversi ma stessa causa e classe fermano la serie", () => {
  const base = [green(1, 8, { data_changed: false }), green(2, 9)];
  const expired = (id, d, artifact) => ({ ...suspended(id, d, "artifact-assente", artifact), object_class: "artifact-deploy" });
  const result = series([...base, expired(3, 10, "artifact 4412"), expired(4, 11, "artifact 4413")]);
  assert.equal(result.valid, true);
  assert.equal(result.stopped, true);
  assert.equal(suspensionKey(expired(3, 10, "a")), suspensionKey(expired(4, 11, "b")));
  const otherClass = series([...base, expired(3, 10, "artifact 4412"),
    { ...suspended(4, 11, "artifact-assente", "log 9"), object_class: "log-deploy" }]);
  assert.equal(otherClass.stopped, false, "stessa causa, classe di oggetto diversa");
  const otherCause = series([...base, expired(3, 10, "artifact 4412"),
    { ...suspended(4, 11, "guasto-github", "artifact 4413"), object_class: "artifact-deploy" }]);
  assert.equal(otherCause.stopped, false, "causa diversa");
  const notConsecutive = series([...base, expired(3, 10, "artifact 4412"), green(4, 11), expired(5, 12, "artifact 4413")]);
  assert.equal(notConsecutive.stopped, false);
});

test("decisione 4: INCONCLUSIVO esterno senza classe di oggetto rende il registro non valido", () => {
  const record = { ...suspended(1, 8, "artifact-assente", "artifact 1"), object_class: undefined };
  assert.match(series([record]).errors.join(";"), /senza classe di oggetto/);
  assert.match(series([{ ...record, object_class: "  " }]).errors.join(";"), /senza classe di oggetto/);
  // SOSPESA-fonte non la richiede: la sorgente è la fonte.
  const fonte = { ...suspended(1, 8, "fonte-non-fresca", "acb_topic_index"), technical: "SOSPESA-fonte", object_class: undefined };
  assert.equal(series([fonte]).valid, true);
});

test("decisione 14/12/2026: U-02 si chiude al primo ciclo verde, non a una serie di 7", () => {
  const one = [green(1, 8, { data_changed: true, regenerated: 0 })];
  assert.equal(series(one).complete, true, "un ciclo verde con consuntivo basta");
  assert.equal(series([...one, { ...green(2, 9), p5: "pendente" }]).complete, false, "nessuna pendente");
  assert.equal(series([...one, { ...green(2, 9), technical: OUTCOMES.FAIL }]).green, 0, "un FAIL azzera");
  assert.deepEqual(series(one).cutover_evidence, { data_unchanged: false, regenerated: false },
    "le evidenze del cutover sono riportate, non richieste per la chiusura");
  assert.deepEqual(series([green(1, 8, { data_changed: false, regenerated: 56 })]).cutover_evidence,
    { data_unchanged: true, regenerated: true });
  // Con target = 1 la finestra non è vincolante: due verdi distanti oltre i
  // 10 giorni non riaprono la fase ombra (caso del ciclo al cutover).
  const far = [green(1, 7), green(2, 20)];
  const distant = series(far);
  assert.equal(distant.withinWindow, true, "target 1: finestra non vincolante");
  assert.equal(distant.complete, true, "target 1: due verdi distanti completano");
  // La serie resta possibile per chi passa un target esplicito.
  const seven = Array.from({ length: 7 }, (_, i) => green(i + 1, 8 + i));
  assert.equal(series(seven, { target: 7 }).complete, true);
  assert.equal(series(seven.slice(0, 6), { target: 7 }).complete, false, "target 7: sei verdi non bastano");
  const stretched = seven.map((r, i) => ({ ...r, date: `2026-12-${String(1 + i * 2).padStart(2, "0")}T05:00:00Z` }));
  assert.equal(series(stretched, { target: 7 }).complete, false, "10 giorni");
});

test("dati: una forma JSON diversa è FAIL anche se spiegabile", () => withFixture({ dataA: [{ n: 3 }], dataB: [{ n: "3" }] }, (fx) => {
  fx.registry.datasets.sanita[0].last_run.at = "2026-12-06T02:00:00Z";
  const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /forma JSON diversa/);
}));

test("metadati: diversi oltre generated_at/updated_at sono FAIL", () => withFixture({}, (fx) => {
  put(join(fx.b, "_file/data/catalog.22222222.json"), JSON.stringify({ updated_at: CATALOG_B, datasets: [{ slug: "farmacie", n: 2 }] }));
  const report = run(fx);
  assert.equal(report.outcome, OUTCOMES.FAIL);
  assert.match(report.differences.join("\n"), /catalog\.json: D3 non attribuibile \(metadato diverso/);
}));

test("attribuzione del registry: verificata solo se coincide con il catalogo del deploy", () => {
  assert.equal(registryAttribution({ generated_at: CATALOG_B }, { updated_at: CATALOG_B }).verified, true);
  assert.equal(registryAttribution({ generated_at: "2026-12-06T07:00:00" }, { updated_at: CATALOG_B }).verified, false);
  assert.equal(registryAttribution(null, { updated_at: CATALOG_B }).verified, false);
  assert.equal(registryAttribution({ generated_at: "x" }, { updated_at: CATALOG_B }).verified, false);
});

// ── Esiti non eseguibili e ingressi del workflow ────────────────────────────

test("INCONCLUSIVO: causa esterna sospende, causa nostra azzera, mai verde", () => withFixture({}, (fx) => {
  for (const status of ["scaduto", "artifact-assente", "deploy-fallito", "guasto-github"]) {
    assert.equal(run(fx, { deployStatus: status }).outcome, OUTCOMES.EXTERNAL, status);
  }
  for (const status of ["commit-diverso", "errore-job", "sconosciuto"]) {
    assert.equal(run(fx, { deployStatus: status }).outcome, OUTCOMES.INTERNAL, status);
  }
  assert.equal(run(fx, { deployDist: join(fx.base, "assente") }).outcome, OUTCOMES.INTERNAL);
  assert.equal(run(fx, { index: null }).outcome, OUTCOMES.INTERNAL);
}));

test("artifact del deploy: disponibile, scaduto, assente", () => {
  assert.equal(artifactState({ artifacts: [{ name: "github-pages", expired: false }] }), "ok");
  assert.equal(artifactState({ artifacts: [{ name: "github-pages", expired: true }] }), "scaduto");
  assert.equal(artifactState({ artifacts: [{ name: "altro", expired: false }] }), "assente");
  assert.equal(artifactState({ artifacts: [] }), "assente");
  assert.equal(artifactState({ artifacts: [{ name: "github-pages" }] }), "assente", "stato di scadenza non dichiarato");
  assert.equal(artifactState(null), "assente");
});

test("run del deploy dello stesso commit: riuscito più recente, fallito o assente", () => {
  const runs = { workflow_runs: [
    { id: 1, conclusion: "success", created_at: "2026-12-06T09:00:00Z" },
    { id: 2, conclusion: "success", created_at: "2026-12-06T10:00:00Z" },
    { id: 3, conclusion: "failure", created_at: "2026-12-06T11:00:00Z" },
  ] };
  assert.deepEqual(deployRun(runs), { status: "ok", run_id: 2, created_at: "2026-12-06T10:00:00Z" });
  assert.equal(deployRun({ workflow_runs: [{ id: 3, conclusion: "cancelled" }] }).status, "deploy-fallito");
  assert.equal(deployRun({ workflow_runs: [] }).status, "commit-diverso");
  assert.equal(deployRun({}).status, "errore-job");
});

test("stato dei loader dal log del deploy, anche con i codici colore", () => {
  const log = [
    "build\tBuild\t2026-12-06T09:06:05Z copy src/data/farmacie.json → load /data/farmacie.json → \x1B[90m[using stale]\x1B[39m success",
    "build\tBuild\t2026-12-06T09:06:05Z copy src/data/catalog.json → \x1B[32mload /data/catalog.json\x1B[39m → [fresh] success",
    "build\tBuild\t2026-12-06T09:06:05Z copy src/data/themes.json → load /data/themes.json → [missing] success",
  ].join("\n");
  assert.deepEqual(deployLoaders(log), { farmacie: "stale", catalog: "fresh", themes: "missing" });
});

test("stato dei loader dal log scaricato con gh recente (codici colore in notazione ^[)", () => {
  // Righe reali del log del deploy 47839302454 (ciclo 1), come le restituisce
  // `gh run view --log` 2.106 sul runner: ESC sostituito da `^[` (asciisanitizer).
  const lines = [
    "^[[90mcopy^[[39m src/data/catalog.json ^[[90m→^[[39m ^[[36mload^[[39m /data/catalog.json ^[[90m→^[[39m ^[[90m[fresh] ^[[39m^[[32msuccess^[[39m ^[[36m1.5 MB^[[39m ^[[90min 3ms^[[39m",
    "^[[90mcopy^[[39m src/data/themes.json ^[[90m→^[[39m ^[[36mload^[[39m /data/themes.json ^[[90m→^[[39m ^[[90m[fresh] ^[[39m^[[32msuccess^[[39m ^[[36m3.84 kB^[[39m ^[[90min 0ms^[[39m",
    "^[[90mcopy^[[39m src/data/chi-cattura-la-crescita-macro.json ^[[90m→^[[39m ^[[36mload^[[39m /data/chi-cattura-la-crescita-macro.json ^[[90m→^[[39m ^[[90m[fresh] ^[[39m^[[32msuccess^[[39m ^[[36m12.1 kB^[[39m ^[[90min 0ms^[[39m",
  ];
  const log = lines.map((line) => `build\tBuild Observable Framework\t2026-12-07T14:17:22Z ${line}`).join("\n");
  const parsed = deployLoaders(log);
  assert.equal(Object.keys(parsed).length, lines.length);
  assert.ok(Object.values(parsed).every((state) => state === "fresh"), JSON.stringify(parsed));
  // Stessa riga con ESC grezzo e con caret: stesso risultato.
  assert.deepEqual(deployLoaders(log.replaceAll("^[", "\x1B")), parsed);
});

// ── Serie dell'ombra ────────────────────────────────────────────────────────

const day = (d) => `2026-12-${String(d).padStart(2, "0")}T05:00:00Z`;
const green = (id, d, extra = {}) => ({ id, date: day(d), technical: OUTCOMES.PASS, p5: "verde", data_changed: true, regenerated: 2, ...extra });
const suspended = (id, d, cause, source) => ({ id, date: day(d), technical: OUTCOMES.EXTERNAL, p5: "verde", data_changed: true, regenerated: 0, cause, source, object_class: "artifact-deploy" });

test("serie: conteggi, sospensioni e azzeramenti con target esplicito", () => {
  const runs = [
    green(1, 8, { data_changed: false, regenerated: 0 }), green(2, 9),
    suspended(3, 10, "scaduto", "artifact 4410"),
    green(4, 11), green(5, 12), green(6, 13), green(7, 14), green(8, 15),
  ];
  const result = series(runs, { target: 7 });
  assert.equal(result.valid, true);
  assert.equal(result.label, "7 verdi, 1 sospese, 0 pendenti");
  assert.deepEqual(result.suspensions_by_cause, { scaduto: { "artifact 4410": 1 } });
  assert.equal(result.complete, true);
});

test("serie: le evidenze del cutover sono riportate ma non bloccano la chiusura", () => {
  const allChanged = Array.from({ length: 7 }, (_, i) => green(i + 1, 8 + i));
  const noUnchanged = series(allChanged);
  assert.equal(noUnchanged.complete, true);
  assert.equal(noUnchanged.cutover_evidence.data_unchanged, false);
  assert.equal(noUnchanged.cutover_evidence.regenerated, true);
  const noRegenerated = series(allChanged.map((r) => ({ ...r, regenerated: 0, data_changed: r.id !== 1 })));
  assert.equal(noRegenerated.complete, true);
  assert.deepEqual(noRegenerated.cutover_evidence, { data_unchanged: true, regenerated: false });
});

test("serie: pendenti, azzeramenti, sospensioni consecutive e finestra", () => {
  const base = [green(1, 8, { data_changed: false }), green(2, 9)];
  assert.equal(series([...base, { ...green(3, 10), p5: "pendente" }]).label, "2 verdi, 0 sospese, 1 pendenti");
  assert.equal(series([...base, { ...green(3, 10), technical: OUTCOMES.FAIL }]).label, "0 verdi, 0 sospese, 0 pendenti");
  assert.equal(series([...base, { ...green(3, 10), p5: "oltre-soglia" }]).green, 0);
  assert.equal(series([...base, { ...green(3, 10), technical: OUTCOMES.INTERNAL }]).green, 0);
  const different = series([...base, suspended(3, 10, "guasto-github", "github"),
    { ...suspended(4, 11, "fonte-non-fresca", "acb_topic_index"), technical: "SOSPESA-fonte" }]);
  assert.equal(different.stopped, false, "due sospensioni di sorgenti diverse non fermano la serie");
  assert.deepEqual(different.suspensions_by_cause, { "guasto-github": { github: 1 }, "fonte-non-fresca": { acb_topic_index: 1 } });
  const sameSource = series([...base, { ...suspended(3, 10, "fonte-non-fresca", "acb_topic_index"), technical: "SOSPESA-fonte" },
    { ...suspended(4, 11, "fonte-non-disponibile", "acb_topic_index"), technical: "SOSPESA-fonte" }]);
  assert.equal(sameSource.stopped, true, "due sospensioni consecutive della stessa sorgente fermano la serie");
  const interrupted = series([...base, suspended(3, 10, "scaduto", "artifact 4410"), green(4, 11),
    suspended(5, 12, "scaduto", "artifact 4411")]);
  assert.equal(interrupted.stopped, false, "non consecutive: una verde in mezzo");
  const late = series(Array.from({ length: 7 }, (_, i) => green(i + 1, 1 + i * 2, { data_changed: i !== 0 })), { target: 7 });
  assert.equal(late.withinWindow, false);
  assert.equal(late.complete, false);
});

test("serie: registro non valido (campi, ordine, duplicati, esiti, sospensioni senza causa)", () => {
  assert.match(series([{ id: 1, date: day(8), technical: OUTCOMES.PASS, p5: "verde" }]).errors.join(";"), /manca data_changed.*manca regenerated/);
  assert.match(series([green(1, 9), green(2, 8)]).errors.join(";"), /ordine non cronologico/);
  assert.match(series([green(1, 8), green(1, 9)]).errors.join(";"), /run_id duplicato 1/);
  assert.match(series([{ ...green(1, 8), technical: "OK" }]).errors.join(";"), /esito tecnico sconosciuto/);
  assert.match(series([{ ...suspended(1, 8, "scaduto", "x"), cause: undefined }]).errors.join(";"), /sospensione senza causa o sorgente/);
  const invalid = series([green(1, 9), green(2, 8)]);
  assert.equal(invalid.valid, false);
  assert.equal(invalid.complete, false);
  assert.equal(series([]).valid, false);
});

test("serie: tipi validati (data_changed booleano, regenerated intero non negativo, run_id intero positivo)", () => {
  const check = (patch, pattern) => assert.match(series([{ ...green(1, 8), ...patch }]).errors.join(";"), pattern);
  check({ data_changed: "false" }, /data_changed deve essere booleano/);
  check({ data_changed: 0 }, /data_changed deve essere booleano/);
  check({ regenerated: -1 }, /regenerated deve essere un intero non negativo/);
  check({ regenerated: 1.5 }, /regenerated deve essere un intero non negativo/);
  check({ regenerated: "2" }, /regenerated deve essere un intero non negativo/);
  check({ id: "47631372617" }, /run_id non valido/);
  check({ id: 0 }, /run_id non valido/);
  check({ id: -3 }, /run_id non valido/);
  check({ id: null }, /run_id non valido/);
  assert.match(series([{ ...suspended(1, 8, "scaduto", "x"), source: 7 }]).errors.join(";"), /devono essere testi/);
  assert.equal(series([green(47631372617, 8, { data_changed: false, regenerated: 0 })]).valid, true);
});

// ── Primitive ───────────────────────────────────────────────────────────────

test("primitive: nomi logici, schema della pagina, normalizzazione e classi", () => {
  assert.equal(logical("_file/data/farmacie.2721c7a1.json"), "_file/data/farmacie.json");
  assert.equal(logical("_import/style.d9087b24.css"), "_import/style.css");
  assert.equal(logical("dataset/farmacie.html"), "dataset/farmacie.html");
  const o = outline(page({ date: "2026-12-05" }));
  assert.deepEqual(o.files, ["../data/farmacie.json"]);
  assert.ok(o.items.includes("h1:Farmacie") && o.items.includes("section#metadati") && o.items.includes("a:/catalogo"));
  const normalized = normalizeHtml(page({ date: "2026-12-05", snapshot: true }), { catalogDate: "2026-12-05", snapshotSha: SHA });
  assert.ok(normalized.includes("Catalogo aggiornato al «R-T1»") && normalized.includes('<dd class="is-mono">«R-T3»</dd>'));
  assert.ok(!normalized.includes("dcl-foot-snapshot"));
  const text = pageText(page({ date: "2026-12-05", snapshot: true }), { catalogDate: "2026-12-05", snapshotSha: SHA });
  assert.ok(!text.some((line) => line.includes("Snapshot dei dati")));
  assert.equal(classify([1, 2], [2, 1]), "D1");
  assert.equal(classify([{ a: 0.1 + 0.2 }], [{ a: 0.3 }]), "D2");
  assert.equal(classify([1], [2]), "D3");
  assert.deepEqual(shape([{ a: 1 }, { a: 2 }]), ["list", { a: "number" }]);
});

test("R-T2/R-T1: forma esatta per lingua, coerente con la pagina (U-05)", () => {
  const block = (label, tab, href = `https://github.com/dataciviclab/data-explorer/tree/${SHA}`) =>
    `<br><span class="dcl-foot-snapshot">${label} <a href="${href}" target="_blank" rel="noopener noreferrer" `
    + `title="${SHA}" aria-label="${label} ${SHA.slice(0, 7)} (${tab})">${SHA.slice(0, 7)}</a></span>`;
  const enBlock = block("Data snapshot", "opens in a new tab");
  const enPage = `<p class="dcl-foot-meta">Catalogue updated as of 2026-12-05 · Open code, methods, and standards${enBlock}</p>`;
  const opts = { catalogDate: "2026-12-05", snapshotSha: SHA, lang: "en" };

  // Forma inglese su pagina inglese: blocco e riga catalogo normalizzati.
  const ok = normalizeHtml(enPage, opts);
  assert.ok(!ok.includes("dcl-foot-snapshot"));
  assert.ok(ok.includes("Catalogue updated as of «R-T1» · "));
  // La lingua si ricava anche dall'attributo `lang` di `<html>`.
  assert.ok(!normalizeHtml(`<html lang="en">${enPage}`, { catalogDate: "2026-12-05", snapshotSha: SHA })
    .includes("dcl-foot-snapshot"));

  // Combinazioni incoerenti o fuori forma: non si normalizzano.
  const mixed = block("Data snapshot", "si apre in una nuova scheda");
  assert.ok(normalizeHtml(enPage.replace(enBlock, mixed), opts).includes("dcl-foot-snapshot"), "etichetta EN, nuova scheda IT");
  assert.ok(normalizeHtml(enPage, { ...opts, lang: "it" }).includes("dcl-foot-snapshot"), "blocco EN su pagina IT");
  assert.ok(normalizeHtml(enPage.replace("Catalogue updated as of", "Catalogo aggiornato al"), opts)
    .includes("Catalogo aggiornato al 2026-12-05 · "), "riga catalogo con etichetta IT su pagina EN: non normalizzata");
  const wrongHref = block("Data snapshot", "opens in a new tab", `https://example.org/tree/${SHA}`);
  assert.ok(normalizeHtml(enPage.replace(enBlock, wrongHref), opts).includes("dcl-foot-snapshot"), "href sbagliato");
  const wrongSha = block("Data snapshot", "opens in a new tab").replace(`title="${SHA}"`, `title="${"a".repeat(40)}"`);
  assert.ok(normalizeHtml(enPage.replace(enBlock, wrongSha), opts).includes("dcl-foot-snapshot"), "title diverso");
});

// ── Review di Gabri (platform-prototype#4, commento 7465686231) ─────────────

test("precisione: indici precedenti ai secondi contro registry ai microsecondi = non confrontabile, mai «aggiornate»", () => {
  assert.equal(sameInstant("2026-12-05T20:21:53Z", "2026-12-05T20:21:53Z"), true);
  assert.equal(sameInstant("2026-12-05T20:21:53.835487", "2026-12-05T20:21:53.835487Z"), true);
  assert.equal(sameInstant("2026-12-05T20:21:53Z", "2026-12-05T20:21:53.835487"), null, "stesso secondo, precisione diversa");
  assert.equal(sameInstant("2026-12-05T20:21:53Z", "2026-12-05T20:21:54.000001"), false, "diversi già ai secondi");
  assert.equal(sameInstant("2026-12-05T20:21:53.8", "2026-12-05T20:21:53.835487"), null);
  assert.equal(sameInstant("2026-12-05T20:21:53.9", "2026-12-05T20:21:53.835487"), false);
  assert.equal(sameInstant("x", "2026-12-05T20:21:53Z"), null);
  assert.equal(precision("2026-12-05T20:21:53.835487Z"), 6);
  assert.equal(precision("2026-12-05T20:21:53Z"), 0);
});

test("precisione: un indice precedente troncato ai secondi non dà «sorgenti aggiornate»", () => {
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.index.files[0].source_updated_at = "2026-11-26T10:09:46Z"; // indice vecchio, riformattato ai secondi
    fx.registry.datasets.sanita[0].last_run.at = "2026-11-26T10:09:46.859804"; // registry con i microsecondi
    const report = run(fx, { deployLoaders: { farmacie: "fresh" } });
    assert.equal(report.outcome, OUTCOMES.FAIL);
    assert.deepEqual(report.explained.filter((e) => e.file === "_file/data/farmacie.json"), []);
    assert.match(report.differences.join("\n"), /D3 non attribuibile/);
  });
  withFixture({ dataA: [{ r: "A" }, { r: "B" }], dataB: [{ r: "B" }, { r: "A" }] }, (fx) => {
    fx.index.files[0].source_updated_at = "2026-11-26T10:09:46Z";
    fx.registry.datasets.sanita[0].last_run.at = "2026-11-26T10:09:46.859804";
    assert.match(run(fx, { deployLoaders: { farmacie: "fresh" } }).differences.join("\n"), /D1 non attribuibile/,
      "neanche regressione: le sorgenti non sono confrontabili");
  });
  withFixture({ dataA: [{ n: 3 }], dataB: [{ n: 4 }] }, (fx) => {
    fx.index.files[0].source_updated_at = "2026-11-26T10:09:46Z";
    fx.registry.datasets.sanita[0].last_run.at = "2026-11-27T08:00:00.123456"; // diverso già ai secondi
    assert.equal(run(fx, { deployLoaders: { farmacie: "fresh" } }).outcome, OUTCOMES.PASS, "sorgenti davvero aggiornate");
  });
});

test("precisione: registry e catalogo con precisioni diverse non verificano l'attribuzione", () => {
  const result = registryAttribution({ generated_at: "2026-12-05T19:57:10.835487" }, { updated_at: "2026-12-05T19:57:10Z" });
  assert.equal(result.verified, false);
  assert.match(result.why, /precisione non confrontabile/);
});

test("vocabolario chiuso: cause e classi di oggetto validate, obbligatorie dove previsto", () => {
  assert.deepEqual([...EXTERNAL_CAUSES], ["scaduto", "artifact-assente", "deploy-fallito", "guasto-github"]);
  const ok = { ...suspended(1, 8, "scaduto", "artifact 1"), object_class: "artifact-deploy" };
  assert.equal(series([ok]).valid, true);
  assert.match(series([{ ...ok, cause: "artifact scaduto" }]).errors.join(";"), /causa fuori vocabolario "artifact scaduto"/);
  assert.match(series([{ ...ok, cause: "fonte-non-fresca" }]).errors.join(";"), /causa fuori vocabolario/, "causa di fonte su un esterno");
  assert.match(series([{ ...ok, object_class: "artifact" }]).errors.join(";"), /classe di oggetto fuori vocabolario "artifact"/);
  assert.match(series([{ ...ok, object_class: undefined }]).errors.join(";"), /senza classe di oggetto/);
  const fonte = { ...ok, technical: "SOSPESA-fonte", cause: "fonte-non-fresca", source: "acb_topic_index", object_class: undefined };
  assert.equal(series([fonte]).valid, true, "per una fonte la classe di oggetto non serve");
  assert.match(series([{ ...fonte, cause: "scaduto" }]).errors.join(";"), /causa fuori vocabolario/);
  assert.match(series([{ ...fonte, object_class: "boh" }]).errors.join(";"), /fuori vocabolario/);
});
