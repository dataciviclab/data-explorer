/**
 * Test per scripts/check-loader-years.mjs — il guardrail che impedisce di
 * reintrodurre una finestra di anni hardcoded nei loader.
 */
import assert from "node:assert/strict";
import test from "node:test";

import {
  hardcodedYearWindows,
  yearWindowFindings,
} from "../scripts/check-loader-years.mjs";

test("accetta gli anni dal registry e i perimetri scalari", () => {
  const clean = `
ANNO_MIN = 2015
years = dataset_years(slug, since=2015, until="last_complete")
YEARS = [ANNO]
LEGISLATURA_MIN = 2022
`;
  assert.deepEqual(yearWindowFindings(clean), []);
});

test("segnala le finestre di anni scritte a mano", () => {
  const bad = [
    "years = list(range(2018, 2025))",
    "years = [2018, 2019]",
    "YEARS = [2020, 2021]",
    "year = 2026",
    "_parquet_refs(slug, [2026], loc)",
    "WHERE EXTRACT(YEAR FROM data) >= 2018",
    "ANNI = [2018, 2019]",
    "WHERE anno BETWEEN 2018 AND 2025",
  ];
  for (const source of bad) {
    assert.ok(yearWindowFindings(source).length > 0, source);
  }
});

test("hardcodedYearWindows restituisce solo i loader da correggere", () => {
  const sources = {
    a: "years = list(range(2018, 2025))",
    b: "years = dataset_years(slug)",
  };
  assert.deepEqual(hardcodedYearWindows(sources), ["a"]);
});
