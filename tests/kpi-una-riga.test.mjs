/** I valori delle schede KPI stanno su una riga: il corpo segue la scheda. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf-8");

test("KPI: il valore non va a capo e si adatta alla larghezza della scheda", () => {
  assert.match(css, /\.card:has\(> \.big\) \{\s*container-type: inline-size;/);
  const regola = css.match(/\.card > \.big \{([^}]*)\}/)?.[1] ?? "";
  assert.match(regola, /white-space: nowrap;/);
  const cqi = Number(regola.match(/font-size: min\(32px, ([\d.]+)cqi\);/)?.[1]);
  // A 32px «€ 157.002.332» è largo 219px: deve stare nella scheda più stretta (153px).
  assert.ok(cqi > 0 && (219 / 32) * (cqi / 100) * 153 <= 153, `corpo troppo grande: ${cqi}cqi`);
  // Da 220px in su il corpo resta quello di prima.
  assert.ok((cqi / 100) * 220 >= 32, `le schede larghe cambierebbero: ${cqi}cqi`);
});
