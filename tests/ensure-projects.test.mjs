/**
 * Test per scripts/ensure-projects.mjs — artefatti dei progetti stantii
 * (review di #326: yml `progetto-pilota` nuovo, projects.json precedente,
 * link rotto su /metodo).
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { inputsFingerprint, projectInputs, staleReason, writeStamp } from "../scripts/ensure-projects.mjs";

function put(root, rel, text) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text, "utf-8");
}

/** Artefatti completi e aggiornati per i progetti indicati. */
function fixture(slugs = ["rifiuti-urbani"]) {
  const root = mkdtempSync(join(tmpdir(), "dcl-projects-"));
  for (const slug of slugs) put(root, `catalog/projects/${slug}.yml`, `repo: ${slug}\n`);
  put(root, "src/data/_projects.py", "# modello\n");
  put(root, "src/data/_registry.py", "# registry\n");
  put(root, "scripts/build_projects.py", "# generatore\n");
  put(root, "src/data/projects.json", JSON.stringify({ projects: slugs.map((slug) => ({ slug })) }));
  for (const slug of slugs) put(root, `src/progetti/${slug}.md`, `---\ntitle: ${slug}\n---\n`);
  writeStamp(root);
  return root;
}

describe("ensure-projects: artefatti stantii", () => {
  it("artefatti completi e generati dagli input attuali: nessuna rigenerazione", () => {
    const root = fixture();
    try {
      assert.equal(staleReason(root), null);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("yml aggiunto dopo la generazione (caso progetto-pilota): rigenera", () => {
    const root = fixture(["rifiuti-urbani"]);
    try {
      put(root, "catalog/projects/progetto-pilota.yml", "repo: progetto-pilota\nstatus: reference\nsuccessor: rifiuti-urbani\n");
      assert.equal(staleReason(root), "input cambiati dopo l'ultima generazione");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("yml modificato, modello, registry o generatore cambiati: rigenera", () => {
    for (const rel of ["catalog/projects/rifiuti-urbani.yml", "src/data/_projects.py", "src/data/_registry.py", "scripts/build_projects.py"]) {
      const root = fixture();
      try {
        put(root, rel, "# cambiato\n");
        assert.equal(staleReason(root), "input cambiati dopo l'ultima generazione", rel);
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });

  it("artefatti presenti ma senza impronta (generati prima di questa correzione): rigenera", () => {
    const root = fixture();
    try {
      rmSync(join(root, "src/data/projects.inputs.json"));
      assert.equal(staleReason(root), "impronta degli input assente");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("pagina mancante per un progetto di projects.json: rigenera", () => {
    const root = fixture(["rifiuti-urbani", "progetto-pilota"]);
    try {
      rmSync(join(root, "src/progetti/progetto-pilota.md"));
      assert.equal(staleReason(root), "pagine mancanti: progetto-pilota");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("projects.json assente o illeggibile: rigenera", () => {
    const root = fixture();
    try {
      writeFileSync(join(root, "src/data/projects.json"), "{", "utf-8");
      assert.equal(staleReason(root), "projects.json illeggibile");
      rmSync(join(root, "src/data/projects.json"));
      assert.equal(staleReason(root), "projects.json assente");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("l'impronta non dipende dai fine riga (checkout CRLF)", () => {
    const root = fixture();
    try {
      const before = inputsFingerprint(root);
      const file = join(root, "catalog/projects/rifiuti-urbani.yml");
      writeFileSync(file, readFileSync(file, "utf-8").replace(/\n/g, "\r\n"), "utf-8");
      assert.equal(inputsFingerprint(root), before);
      assert.equal(staleReason(root), null);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("gli input sono gli yml del catalogo, il modello, il registry e il generatore", () => {
    const root = fixture(["b", "a"]);
    try {
      assert.deepEqual(projectInputs(root), [
        "catalog/projects/a.yml",
        "catalog/projects/b.yml",
        "src/data/_projects.py",
        "src/data/_registry.py",
        "scripts/build_projects.py",
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("ogni modulo locale importato da build_projects.py è nell'impronta", () => {
    const src = readFileSync(new URL("../scripts/build_projects.py", import.meta.url), "utf-8");
    const local = [...src.matchAll(/^from (_[a-z]\w*) import/gm)].map((m) => `src/data/${m[1]}.py`);
    assert.ok(local.includes("src/data/_registry.py"));
    for (const rel of local) assert.ok(projectInputs().includes(rel), rel);
  });

  it("l'impronta è ignorata da Git, come gli altri artefatti dei progetti", () => {
    const gitignore = readFileSync(new URL("../.gitignore", import.meta.url), "utf-8");
    assert.match(gitignore, /^src\/data\/projects\.inputs\.json$/m);
  });
});

describe("generate-config: nessuna seconda definizione di font e favicon", () => {
  it("FONT_FACE, ICON_LINKS e FONT_CSS non esistono più: la fonte unica è inject-head.mjs", () => {
    const src = readFileSync(new URL("../scripts/generate-config.mjs", import.meta.url), "utf-8");
    assert.doesNotMatch(src, /FONT_FACE|ICON_LINKS|FONT_CSS/);
    assert.doesNotMatch(src, /ibm-plex-[a-z]+-latin-\d{3}-normal\.woff2/);
    const inject = readFileSync(new URL("../scripts/inject-head.mjs", import.meta.url), "utf-8");
    assert.match(inject, /ibm-plex-sans-latin-400-normal\.woff2/);
    assert.match(inject, /favicon-dark\.svg/);
  });
});
