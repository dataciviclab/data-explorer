/**
 * observatory-page-data.mjs — dati delle pagine Osservatori, Scheda fonte e
 * Visualizzazioni, letti al build dallo snapshot installato (`src/data/`) o,
 * con i loader, dalla loro cache. Nessuna rete e nessun loader eseguito.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as Plot from "@observablehq/plot";
import { classiMappa } from "../src/import/blocks.js";
import { resolveDataset } from "../src/import/i18n/routes.js";
import { projectItaly } from "../src/import/viz-hub.js";
import { readFrontMatter } from "./frames.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function readData(name, root = ROOT) {
  const live = join(root, "src/data", name);
  const cached = join(root, "src/.observablehq/cache/data", name);
  // Con uno snapshot installato vale solo lo snapshot, mai una cache rimasta lì.
  const path = existsSync(live) || existsSync(join(root, ".snapshot/installed.json")) ? live : cached;
  return JSON.parse(readFileSync(path, "utf-8"));
}

export const observatoryData = (root = ROOT) => readData("osservatorio.json", root);

/** Scheda di una fonte: dati del registro e del radar, dataset del catalogo collegati. */
export function sourcePageData(id, root = ROOT) {
  const obs = observatoryData(root);
  const source = obs.sources.find((s) => s.id === id);
  if (!source) throw new Error(`osservatori/${id}: fonte assente da osservatorio.json`);
  const linked = readData("catalog.json", root).datasets.filter((d) => d.source_id === id);
  const cards = readData("cards.json", root);
  const published = linked.filter((d) => d.published && resolveDataset(d).href).sort((a, b) => a.name.localeCompare(b.name, "it"))
    .map((d) => ({ ...d, licence: cards[d.url_slug]?.license ?? null }));
  return { obs, source, published, unpublished: linked.length - published.length };
}

/** Tipi di vista riconosciuti nel codice di una dashboard. */
const MARKS = {
  map: /regioni\.topojson|\bplot\.geo\(/i,
  series: /\bplot\.(?:line|lineY|areaY)\(/i,
  comparison: /\bplot\.(?:barX|barY|cell)\(/i,
};
/** Tipi di vista dei blocchi di una scheda (`cards.json`). */
const BLOCKS = { map: "map", series: "series", ranking: "comparison", composition: "comparison" };
export const VIEW_TYPES = ["map", "series", "comparison"];

export function viewTypes(markdown, blocks = []) {
  const found = new Set(blocks.map((b) => BLOCKS[b.type]).filter(Boolean));
  for (const id of VIEW_TYPES) if (MARKS[id].test(markdown)) found.add(id);
  return VIEW_TYPES.filter((id) => found.has(id));
}

/**
 * Viste già pubblicate, ognuna al proprio indirizzo: le viste incrociate e le
 * pagine dei dataset con almeno un grafico. Il tipo si ricava dal codice della
 * pagina (o dai blocchi della scheda), non da un elenco scritto a mano.
 */
export function publishedViews(root = ROOT) {
  const crossDir = join(root, "src/cross-views");
  const cross = readdirSync(crossDir).filter((f) => f.endsWith(".md")).sort().map((f) => {
    const { title, description, period } = readFrontMatter(readFileSync(join(crossDir, f), "utf-8"));
    return { href: `/cross-views/${f.slice(0, -3)}`, title, description, period };
  });
  const cards = readData("cards.json", root);
  const catalog = readData("catalog.json", root);
  const datasets = catalog.datasets.filter((d) => d.published).map((d) => {
    const to = resolveDataset(d);
    if (!to.href) return null;
    const page = join(root, `src/dataset/${d.url_slug}.md`);
    const markdown = to.kind === "dashboard" && existsSync(page) ? readFileSync(page, "utf-8") : "";
    const blocks = to.kind === "dashboard" ? [] : cards[d.url_slug]?.blocks ?? [];
    return { dataset: d, types: viewTypes(markdown, blocks) };
  }).filter((v) => v && v.types.length).sort((a, b) => a.dataset.name.localeCompare(b.dataset.name, "it"));
  return { cross, datasets, catalogDate: String(catalog.updated_at).slice(0, 10) };
}

/** Le 20 regioni: codice ISTAT, NUTS2 come nel prototipo, nome mostrato in pagina. */
const REGION_ROWS = [["01", "ITC1", "Piemonte"], ["02", "ITC2", "Valle d'Aosta"], ["03", "ITC4", "Lombardia"], ["04", "ITH1/ITH2", "Trentino-Alto Adige"], ["05", "ITH3", "Veneto"], ["06", "ITH4", "Friuli-Venezia Giulia"], ["07", "ITC3", "Liguria"], ["08", "ITH5", "Emilia-Romagna"], ["09", "ITI1", "Toscana"], ["10", "ITI2", "Umbria"], ["11", "ITI3", "Marche"], ["12", "ITI4", "Lazio"], ["13", "ITF1", "Abruzzo"], ["14", "ITF2", "Molise"], ["15", "ITF3", "Campania"], ["16", "ITF4", "Puglia"], ["17", "ITF5", "Basilicata"], ["18", "ITF6", "Calabria"], ["19", "ITG1", "Sicilia"], ["20", "ITG2", "Sardegna"]];
export const REGIONS = REGION_ROWS.map(([, , name]) => name);
const plain = (s) => String(s).toUpperCase().replace(/[^A-Z]/g, "");
const REGION_BY_NAME = new Map([...REGIONS.map((r) => [plain(r), r]), ["FVGIULIA", "Friuli-Venezia Giulia"]]);

/** Nome regionale della fonte nel nome della pagina; le due Province autonome solo se sommabili. */
export function regionName(name, { mergePA = false } = {}) {
  if (/BOLZANO|TRENTO/i.test(name)) return mergePA ? "Trentino-Alto Adige" : null;
  return REGION_BY_NAME.get(plain(name)) ?? null;
}

/**
 * Indicatori della mappa regionale: gli stessi file e gli stessi calcoli delle
 * pagine dei dataset, sull'ultimo anno. `num`/`den`: rapporto tra somme, mai
 * media di percentuali o di medie. `mergePA`: importi e conteggi sommabili,
 * quindi Trento + Bolzano.
 */
const INDICATORS = [
  { id: "farmaceutica", slug: "spesa-farmaceutica", file: "aifa-spesa.json", year: "anno", region: "regione", num: "spesa_convenzionata", mergePA: true, format: "euro" },
  { id: "irpef", slug: "irpef-comunale", file: "irpef-regioni.json", year: "anno_di_imposta", region: "regione", num: "reddito_imponibile_eur", den: "numero_contribuenti", mergePA: true, format: "euro" },
  { id: "differenziata", slug: "rifiuti-urbani", file: "ispra-regioni.json", year: "anno", region: "regione", num: "totale_rd_tonnellate", den: "totale_ru_tonnellate", scale: 100, format: "pct" },
  // Con fitti imputati (pres_aff_imp 1), come la vista iniziale della pagina.
  { id: "gini", slug: "istat-gini-regionale", file: "istat-gini-regionale.json", year: "anno", region: "regione", num: "gini", where: (r) => r.pres_aff_imp === 1, format: "index" },
  { id: "lea", slug: "bdap-lea", file: "bdap-lea-regioni.json", year: "anno_riferimento", region: "descrizione_regione", num: "importo_totale", mergePA: true, format: "euro" },
];

export function regionalIndicators(root = ROOT) {
  const catalog = readData("catalog.json", root).datasets;
  const cards = readData("cards.json", root);
  return INDICATORS.map((def) => {
    const all = readData(def.file, root).filter((r) => !def.where || def.where(r));
    const year = Math.max(...all.map((r) => r[def.year]));
    const sums = new Map();
    for (const r of all) {
      const region = r[def.year] === year && Number.isFinite(r[def.num]) ? regionName(r[def.region], def) : null;
      if (!region) continue;
      const s = sums.get(region) ?? { num: 0, den: 0 };
      s.num += r[def.num];
      if (def.den) s.den += r[def.den];
      sums.set(region, s);
    }
    const rows = REGION_ROWS.map(([code, nuts2, name]) => {
      const s = sums.get(name);
      const value = !s ? null : def.den ? (s.den ? (s.num / s.den) * (def.scale ?? 1) : null) : s.num;
      return { code, nuts2, name, value };
    });
    return { id: def.id, format: def.format, year, ...classify(rows), dataset: catalog.find((d) => d.url_slug === def.slug), licence: cards[def.slug]?.license ?? null };
  });
}

/** Posizione, classe e colore di ogni regione: le stesse soglie a quantili delle mappe dei dataset. */
export function classify(rows) {
  const known = rows.map((r) => r.value).filter((v) => v !== null);
  const { soglie, range } = classiMappa(known, ["1", "2", "3", "4", "5", "6", "7"], Plot);
  const edges = [Math.min(...known), ...soglie, Math.max(...known)];
  const order = [...known].sort((a, b) => b - a);
  const binOf = (v) => soglie.filter((t) => v >= t).length;
  return {
    covered: known.length,
    bins: range.map((color, i) => ({ min: edges[i], max: edges[i + 1], color, count: known.filter((v) => binOf(v) === i).length })),
    rows: rows.map((r) => {
      if (r.value === null) return { ...r, bin: null, color: null, rank: null };
      const bin = binOf(r.value);
      return { ...r, bin, color: range[bin], rank: order.indexOf(r.value) + 1 };
    }),
  };
}

/** Punti di una linea che servono entro la tolleranza (Douglas-Peucker). */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const [ax, ay] = points[0], [bx, by] = points.at(-1);
  const len = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  points.forEach(([x, y], i) => {
    const d = len ? Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / len : Math.hypot(x - ax, y - ay);
    if (d > far) [far, at] = [d, i];
  });
  if (far <= tolerance) return [points[0], points.at(-1)];
  return [...simplify(points.slice(0, at + 1), tolerance).slice(0, -1), ...simplify(points.slice(at), tolerance)];
}

/**
 * Contorni delle regioni come tracciati SVG nella proiezione del prototipo, dai
 * confini ISTAT di `regioni.topojson`. La semplificazione agisce sui confini
 * condivisi, quindi due regioni vicine restano combacianti; un quarto di unità
 * equivale a un quarto di pixel nella mappa del prototipo.
 */
export function regionPaths(root = ROOT, tolerance = 0.25) {
  const topo = readData("regioni.topojson", root);
  const { scale: [sx, sy], translate: [tx, ty] } = topo.transform;
  const arcs = topo.arcs.map((arc) => {
    let x = 0, y = 0;
    const points = arc.map(([dx, dy]) => projectItaly((x += dx) * sx + tx, (y += dy) * sy + ty));
    return simplify(points, tolerance).map(([px, py]) => `${Number(px.toFixed(1))} ${Number(py.toFixed(1))}`);
  });
  const ring = (ids) => ids.flatMap((i, k) => {
    const points = i < 0 ? [...arcs[~i]].reverse() : arcs[i];
    return k ? points.slice(1) : points;
  });
  // Una regione può avere più geometrie (le isole sono a parte): i tracciati si sommano.
  const paths = {};
  for (const g of topo.objects.regioni.geometries) {
    const polygons = g.type === "MultiPolygon" ? g.arcs : [g.arcs];
    const d = polygons.flat().map(ring).filter((p) => new Set(p).size > 2).map((p) => `M${p.join("L")}Z`).join("");
    const code = String(g.properties.COD_REG).padStart(2, "0");
    paths[code] = (paths[code] ?? "") + d;
  }
  return paths;
}

/** Emissioni da processi energetici per settore: lo stesso file della pagina del dataset. */
export function emissionSeries(root = ROOT) {
  const rows = [...readData("ispra-emissioni-ghg.json", root)].sort((a, b) => a.anno - b.anno);
  return {
    rows, dataset: readData("catalog.json", root).datasets.find((d) => d.url_slug === "ispra-emissioni-ghg"),
    licence: readData("cards.json", root)["ispra-emissioni-ghg"]?.license ?? null,
  };
}
