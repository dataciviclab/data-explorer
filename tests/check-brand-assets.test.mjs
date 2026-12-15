/**
 * Test di `scripts/check-brand-assets.mjs` (U-01): copie degli asset di marca
 * byte per byte rispetto a `catalog/brand/MANIFEST.json`.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { MANIFEST, USO, erroreArgomenti, sha256, verifica } from "../scripts/check-brand-assets.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "check-brand-assets.mjs");
const manifest = JSON.parse(readFileSync(join(ROOT, MANIFEST), "utf-8"));
const FILE = Object.keys(manifest.file);

/** Copia manifest e asset in una cartella temporanea, per alterarli senza toccare il repo. */
const tmp = [];
function copiaRepo() {
  const dir = mkdtempSync(join(tmpdir(), "brand-assets-"));
  tmp.push(dir);
  for (const rel of [MANIFEST, ...FILE]) cpSync(join(ROOT, rel), join(dir, rel));
  return dir;
}
after(() => tmp.forEach((d) => rmSync(d, { recursive: true, force: true })));

describe("check-brand-assets: caso positivo", () => {
  it("il manifest elenca simbolo e favicon con la provenienza da lab-ops", () => {
    assert.deepEqual(FILE.sort(), ["catalog/brand/symbol.svg", "src/favicon-dark.svg", "src/favicon.svg"]);
    assert.equal(manifest.canonico.repo, "dataciviclab/lab-ops");
    for (const voce of Object.values(manifest.file)) {
      assert.match(voce.sha256, /^[0-9a-f]{64}$/);
      assert.match(voce.sorgente, /^standards\/assets\/logo\/[a-z-]+\.svg$/);
    }
  });

  it("le copie del repo coincidono con il manifest", () => {
    assert.deepEqual(verifica(), []);
  });

  it("la CLI esce con 0", () => {
    const r = spawnSync(process.execPath, [SCRIPT, "--check"], { encoding: "utf-8" });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /3 copie allineate/);
  });
});

describe("check-brand-assets: casi negativi", () => {
  it("un byte cambiato in una copia è una divergenza", () => {
    const dir = copiaRepo();
    const f = join(dir, "catalog/brand/symbol.svg");
    writeFileSync(f, readFileSync(f, "utf-8").replace("#1E4FD0", "#0D6373"));
    const errori = verifica(dir);
    assert.equal(errori.length, 1);
    assert.match(errori[0], /^catalog\/brand\/symbol\.svg: sha256 /);
  });

  it("un checkout con CRLF è una divergenza (gli hash valgono per LF)", () => {
    const dir = copiaRepo();
    const f = join(dir, "src/favicon.svg");
    writeFileSync(f, readFileSync(f, "utf-8").replace(/\n/g, "\r\n"));
    assert.match(verifica(dir).join("\n"), /src\/favicon\.svg: sha256/);
  });

  it("una copia mancante è una divergenza", () => {
    const dir = copiaRepo();
    unlinkSync(join(dir, "src/favicon-dark.svg"));
    assert.deepEqual(verifica(dir), ["src/favicon-dark.svg: mancante"]);
  });

  it("un hash del manifest alterato è una divergenza", () => {
    const dir = copiaRepo();
    const m = JSON.parse(readFileSync(join(dir, MANIFEST), "utf-8"));
    m.file["src/favicon.svg"].sha256 = "0".repeat(64);
    writeFileSync(join(dir, MANIFEST), JSON.stringify(m));
    assert.match(verifica(dir).join("\n"), /src\/favicon\.svg: sha256 .* ≠ manifest 0{64}/);
  });

  it("senza manifest il controllo fallisce", () => {
    const dir = mkdtempSync(join(tmpdir(), "brand-assets-"));
    tmp.push(dir);
    assert.deepEqual(verifica(dir), [`manifest mancante: ${MANIFEST}`]);
  });

  it("sha256 coincide con l'hash dei byte", () => {
    const f = join(ROOT, "src/favicon.svg");
    assert.equal(sha256(f), manifest.file["src/favicon.svg"].sha256);
  });
});

describe("check-brand-assets: argomenti della CLI", () => {
  const cli = (args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf-8" });

  it("--check è l'unica invocazione ammessa", () => {
    assert.equal(erroreArgomenti(["--check"]), null);
  });

  it("senza --check, con argomenti sconosciuti o ripetuti l'invocazione è errata", () => {
    assert.equal(erroreArgomenti([]), "manca --check");
    assert.equal(erroreArgomenti(["--chek"]), "argomenti non riconosciuti: --chek");
    assert.equal(erroreArgomenti(["--check", "--fix"]), "argomenti non riconosciuti: --fix");
    assert.equal(erroreArgomenti(["--check", "--check"]), "--check ripetuto");
  });

  for (const args of [[], ["--chek"], ["--CHECK"], ["--check", "--fix"], ["--check", "extra"], ["--check", "--check"]]) {
    it(`la CLI esce con 2 senza controllare nulla: [${args.join(" ")}]`, () => {
      const r = cli(args);
      assert.equal(r.status, 2, r.stdout + r.stderr);
      assert.equal(r.stdout, "");
      assert.ok(r.stderr.includes(USO), r.stderr);
    });
  }
});
