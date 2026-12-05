/**
 * Validatore JS dell'indice contro lo schema canonico (U-02, H1). Fixture
 * condivise con tests/test_index_schema.py: stessi casi, stessi errori.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { SCHEMA_PATH, loadSchema, validateIndex } from "../scripts/index-schema.mjs";

const FIXTURES = join(import.meta.dirname, "fixtures", "snapshot-index");
const { cases } = JSON.parse(readFileSync(join(FIXTURES, "cases.json"), "utf-8"));
const load = (name) => JSON.parse(readFileSync(join(FIXTURES, name), "utf-8"));

for (const testCase of cases) {
  test(`fixture condivisa: ${testCase.file}`, () => {
    assert.deepEqual(validateIndex(load(testCase.file)), testCase.errors);
  });
}

test("la copia dello schema è quella canonica di lab-ops (blob git)", () => {
  const data = readFileSync(SCHEMA_PATH);
  const blob = createHash("sha1").update(Buffer.concat([Buffer.from(`blob ${data.length}\0`), data])).digest("hex");
  // Stesso valore di CANONICAL_SCHEMA["blob"] in scripts/index_schema.py
  const python = readFileSync(join(import.meta.dirname, "..", "scripts", "index_schema.py"), "utf-8");
  assert.ok(python.includes(`"blob": "${blob}"`), `blob ${blob} diverso da quello dichiarato`);
});

test("una parola chiave non gestita è un errore, non viene ignorata", () => {
  const schema = loadSchema();
  schema.properties.generated_at = { type: "string", maxLength: 30 };
  assert.throws(() => validateIndex(load("valido-lotto-c.json"), schema), /maxLength/);
});
