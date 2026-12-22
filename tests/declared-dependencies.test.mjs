/**
 * I pacchetti importati dagli script sono dichiarati in package.json.
 *
 * Una dipendenza transitiva funziona finché un altro pacchetto la installa:
 * qui l'import non dichiarato diventa un errore prima di rompersi in CI o nel
 * deploy. Il perimetro è `scripts/`, che gira anche nel workflow di deploy.
 *
 * Il controllo riguarda gli import ES modules con specificatore identificabile
 * staticamente: `import`, `export … from` e `import("…")` con una stringa
 * letterale, nei file `.js` e `.mjs`. Restano fuori `require()`, gli
 * specificatori calcolati a runtime e i comandi avviati come processi.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { isBuiltin } from "node:module";
import { fileURLToPath } from "node:url";
import { join, relative } from "node:path";
import { parse } from "acorn";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** Specificatori statici di un modulo: import, export … from e import("…") con stringa letterale. */
function specifiers(code) {
  const found = [];
  const visit = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) return node.forEach(visit);
    if (/^(Import|ExportNamed|ExportAll)(Declaration|Expression)$/.test(node.type ?? "") && typeof node.source?.value === "string") {
      found.push(node.source.value);
    }
    Object.values(node).forEach(visit);
  };
  visit(parse(code, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true }));
  return found;
}

/** Nome del pacchetto npm, o null per percorsi, URL e moduli di Node. */
function packageName(specifier) {
  if (/^(\.|\/|#|[a-z]+:)/.test(specifier) || isBuiltin(specifier)) return null;
  return specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/");
}

/** Pacchetti importati da un modulo e assenti dall'elenco dei dichiarati. */
const undeclared = (code, declared) => [...new Set(specifiers(code).map(packageName))].filter((name) => name && !declared.has(name));

describe("dipendenze dichiarate", () => {
  it("ogni pacchetto importato da scripts/ è in package.json", () => {
    const { dependencies, devDependencies } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf-8"));
    const declared = new Set(Object.keys({ ...dependencies, ...devDependencies }));
    const files = readdirSync(join(ROOT, "scripts"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.m?js$/.test(entry.name))
      .map((entry) => join(entry.parentPath ?? entry.path, entry.name));
    assert.ok(files.length > 0, "nessuno script trovato");
    const missing = files.flatMap((file) =>
      undeclared(readFileSync(file, "utf-8"), declared).map((name) => `${relative(ROOT, file)}: ${name}`));
    assert.deepEqual(missing, []);
  });

  it("riconosce import, export e import dinamici non dichiarati; ignora moduli di Node e percorsi", () => {
    const code = [
      'import { parse } from "acorn";',
      'import x from "@ambito/pacchetto/parte.js";',
      'export { y } from "esportato";',
      'const z = await import("dinamico");',
      'import fs from "node:fs"; import path from "path"; import q from "./locale.mjs";',
    ].join("\n");
    assert.deepEqual(undeclared(code, new Set(["acorn"])), ["@ambito/pacchetto", "esportato", "dinamico"]);
  });
});
