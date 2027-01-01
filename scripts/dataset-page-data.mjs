/**
 * dataset-page-data.mjs — dati della pagina unificata di un dataset, dallo
 * snapshot installato (`src/data/`, `.snapshot/installed.json`): nessuna rete,
 * nessun loader. Senza snapshot (`build:loaders`, job `integration`) il catalogo
 * viene dalla cache dei loader, dove lo scrive `generate-config.mjs --loaders`.
 * Lo usano i page loader `src/catalogo/[slug].md.js` e
 * `src/en/catalog/[slug].md.js` (la loro cache si svuota a ogni
 * `generate-config.mjs`, quindi i valori sono sempre quelli dello snapshot).
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { relatedDatasets } from "./frames.mjs";
import { coperturaNuts3, coperturaProvince } from "../src/import/dataset-detail.js";
import { aggregateMapRows } from "../src/import/blocks.js";
import { GEOMETRIE } from "../src/import/geometrie.js";
import { conteggiPerNota } from "./nuts3-non-disegnati.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Valore di `--slug` passato da Framework al page loader. */
export function slugArg(argv = process.argv.slice(2)) {
  const i = argv.findIndex((a) => a === "--slug" || a.startsWith("--slug="));
  const slug = i < 0 ? null : argv[i].includes("=") ? argv[i].slice(7) : argv[i + 1];
  if (!slug) throw new Error("page loader del dataset: manca --slug");
  return slug;
}

/** Catalogo: `src/data` dello snapshot; la cache dei loader solo se non c'è uno snapshot installato. */
export function catalogPath(root = ROOT) {
  const installed = existsSync(join(root, ".snapshot/installed.json"));
  const cached = "src/.observablehq/cache/data/catalog.json";
  return !installed && !existsSync(join(root, "src/data/catalog.json")) && existsSync(join(root, cached)) ? cached : "src/data/catalog.json";
}

export function datasetPageData(slug, locale, root = ROOT) {
  const json = (p) => JSON.parse(readFileSync(join(root, p), "utf-8"));
  const cards = json("src/data/cards.json");
  const catalog = json(catalogPath(root));
  const card = Object.hasOwn(cards, slug) ? cards[slug] : null;
  const dataset = catalog.datasets.find((d) => d.url_slug === slug && d.published);
  if (!card || !dataset) throw new Error(`${slug}: slug migrato senza scheda pubblicata nello snapshot`);
  const installed = join(root, ".snapshot/installed.json");
  let provinceGeo = null;
  const copertura = card.blocks.map((b) => {
    if (b.type !== "map") return null;
    if (b.level === "nuts3") {
      const nuts3 = json(`src/data/${GEOMETRIE["gisco-nuts3-2021-60m"].file}`);
      return { ...coperturaNuts3(b, nuts3), nonDisegnati: conteggiPerNota(slug, b, nuts3) };
    }
    if (b.level === "province") {
      provinceGeo ??= json(`src/data/${GEOMETRIE["istat-province-2026"].file}`).objects.provinces.geometries;
      return coperturaProvince(b, { features: provinceGeo });
    }
    // Una regione può avere più poligoni nel file: si contano i nomi.
    const geometrie = json(`src/data/${GEOMETRIE["istat-regioni-2026"].file}`).objects.regioni.geometries;
    return { n: aggregateMapRows(b.data).filter((r) => typeof r.value === "number").length, tot: new Set(geometrie.map((g) => g.properties.DEN_REG)).size, anno: b.year };
  });
  return {
    card,
    dataset,
    related: relatedDatasets(dataset, catalog, locale),
    // Data dell'indice dello snapshot; senza indice (build:loaders) non si deduce.
    snapshotAt: existsSync(installed) ? JSON.parse(readFileSync(installed, "utf-8")).generated_at : null,
    copertura,
  };
}
