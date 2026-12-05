/**
 * index-schema.mjs — validazione dell'indice degli snapshot contro lo schema
 * JSON canonico (U-02). Gemello di `scripts/index_schema.py`: stessa logica,
 * stessi messaggi, fixture condivise in `tests/fixtures/snapshot-index/`.
 *
 * Lo schema è la copia byte per byte, versionata in
 * `schemas/snapshot-index.schema.json`, di quello canonico di lab-ops: nessun
 * fetch remoto durante il build. Sottoinsieme di JSON Schema 2020-12 gestito:
 * `$ref` locali, `type`, `const`, `enum`, `pattern`, `required`, `properties`,
 * `additionalProperties`, `items`, `minItems`, `minimum`, `oneOf`; `format`,
 * `description`, `title` sono annotazioni. Una parola chiave non gestita è un
 * errore, mai ignorata.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SCHEMA_PATH = join(ROOT, "schemas", "snapshot-index.schema.json");

const ANNOTATIONS = new Set(["$schema", "$id", "$defs", "title", "description", "format"]);
const HANDLED = new Set([
  "$ref", "type", "const", "enum", "pattern", "required", "properties",
  "additionalProperties", "items", "minItems", "minimum", "oneOf",
]);

export function loadSchema(path = SCHEMA_PATH) {
  return JSON.parse(readFileSync(path, "utf-8"));
}

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function typeOk(value, name) {
  switch (name) {
    case "null": return value === null;
    case "boolean": return typeof value === "boolean";
    case "integer": return Number.isInteger(value);
    case "number": return typeof value === "number" && Number.isFinite(value);
    case "string": return typeof value === "string";
    case "array": return Array.isArray(value);
    case "object": return isObject(value);
    default: throw new Error(`tipo JSON Schema non gestito: ${name}`);
  }
}

function resolveRef(root, ref) {
  if (!ref.startsWith("#/")) throw new Error(`$ref non locale non gestito: ${ref}`);
  return ref.slice(2).split("/").reduce((node, part) => node[part], root);
}

// Stessa resa di json.dumps(ensure_ascii=False) per i valori scalari delle fixture.
const show = (value) => JSON.stringify(value);

function equal(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function check(value, schema, root, where, errors) {
  const unknown = Object.keys(schema).filter((k) => !HANDLED.has(k) && !ANNOTATIONS.has(k));
  if (unknown.length) throw new Error(`parole chiave JSON Schema non gestite: ${unknown.sort().join(", ")}`);
  if ("$ref" in schema) check(value, resolveRef(root, schema.$ref), root, where, errors);
  if ("oneOf" in schema) {
    let matches = 0;
    for (const option of schema.oneOf) {
      const sub = [];
      check(value, option, root, where, sub);
      if (!sub.length) matches += 1;
    }
    if (matches !== 1) {
      errors.push(`schema: ${where}: valore non ammesso ${show(value)}`);
      return;
    }
  }
  if ("type" in schema) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.some((t) => typeOk(value, t))) {
      errors.push(`schema: ${where}: tipo non valido (atteso ${types.join("|")})`);
      return;
    }
  }
  if ("const" in schema && !equal(value, schema.const)) errors.push(`schema: ${where}: deve valere ${show(schema.const)}`);
  if ("enum" in schema && !schema.enum.some((option) => equal(option, value))) {
    errors.push(`schema: ${where}: valore non ammesso ${show(value)}`);
  }
  if ("pattern" in schema && typeof value === "string" && !new RegExp(schema.pattern).test(value)) {
    errors.push(`schema: ${where}: formato non valido`);
  }
  if ("minimum" in schema && typeof value === "number" && value < schema.minimum) {
    errors.push(`schema: ${where}: minimo ${schema.minimum}`);
  }
  if (isObject(value)) {
    for (const key of schema.required ?? []) if (!(key in value)) errors.push(`schema: ${where}: manca '${key}'`);
    const props = schema.properties ?? {};
    const extra = schema.additionalProperties ?? true;
    for (const key of Object.keys(value).sort()) {
      const child = `${where}.${key}`;
      if (key in props) check(value[key], props[key], root, child, errors);
      else if (extra === false) errors.push(`schema: ${where}: proprietà non ammessa '${key}'`);
      else if (isObject(extra)) check(value[key], extra, root, child, errors);
    }
  }
  if (Array.isArray(value)) {
    if ("minItems" in schema && value.length < schema.minItems) errors.push(`schema: ${where}: almeno ${schema.minItems} elementi`);
    if ("items" in schema) value.forEach((item, i) => check(item, schema.items, root, `${where}[${i}]`, errors));
  }
}

/** Percorsi ripetuti in `files[]`, controllati prima di ogni conversione in mappa. */
export function duplicatePaths(index) {
  const files = isObject(index) ? index.files : undefined;
  if (!Array.isArray(files)) return [];
  const seen = new Set();
  const errors = [];
  for (const entry of files) {
    const path = isObject(entry) ? entry.path : undefined;
    if (typeof path === "string") {
      if (seen.has(path)) errors.push(`schema: index.files: percorso duplicato ${path}`);
      seen.add(path);
    }
  }
  return errors;
}

/** Errori dell'indice rispetto allo schema canonico (vuoto = valido). */
export function validateIndex(index, schema = loadSchema()) {
  const errors = [];
  check(index, schema, schema, "index", errors);
  return [...errors, ...duplicatePaths(index)];
}
