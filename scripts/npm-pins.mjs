/**
 * npm-pins.mjs — versioni bloccate degli import `npm:` del sito (R-11, U-02).
 *
 * Observable Framework risolve gli import `npm:` (espliciti, impliciti come
 * `Plot`, `d3`, `Inputs`, `htl`, e le loro dipendenze) **al build**, chiedendo
 * al registro npm l'ultima versione compatibile. Senza blocco lo stesso
 * snapshot non produce lo stesso sito nel tempo (spike B0, SNAPSHOTS.md §10):
 * è un criterio obbligatorio di cutover (§9).
 *
 * Il resolver di Framework (`resolveNpmVersion`, 1.13.4) cerca prima nella
 * cartella delle versioni note (`src/.observablehq/cache/_npm/<nome>@<versione>`)
 * e interroga il registro solo se nessuna soddisfa l'intervallo richiesto. Qui:
 *
 *   node scripts/npm-pins.mjs seed
 *       prima del build: svuota la cartella npm di Framework e dichiara solo
 *       le versioni di `npm-pins.json` (una cartella vuota per versione): ogni
 *       import si risolve sulla versione bloccata e ogni byte si riscarica
 *       sotto la guardia, che ne verifica lo sha256.
 *   node scripts/npm-pins.mjs verify <dist>
 *       dopo il build, fail-closed: ogni versione risolta dal build (cartella
 *       delle versioni) e ogni pacchetto copiato in `<dist>/_npm` deve essere
 *       quella bloccata. Una risoluzione dal registro (intervallo non
 *       soddisfatto, pacchetto nuovo) rende rosso il build. Comprende le
 *       librerie che Framework risolve per il bundle del client anche se le
 *       pagine non le usano (react, leaflet, echarts, …): finiscono come
 *       stringhe di versione in `_observablehq/client.js`.
 *   node scripts/npm-pins.mjs record
 *       manutenzione esplicita (`npm run npm-pins:record`): svuota la cartella
 *       delle versioni npm, esegue un build **non bloccato** con
 *       `scripts/npm-guard.mjs` in modalità `record` e riscrive `npm-pins.json`
 *       con le versioni risolte e lo sha256 dei byte scaricati da jsDelivr
 *       (`integrity`). Si committa e si rivede come qualunque aggiornamento di
 *       dipendenze.
 *
 * Il controllo delle versioni risultanti (`verify`) non basta da solo: una
 * risoluzione dal registro che restituisce per caso la versione bloccata
 * passerebbe. La guardia `scripts/npm-guard.mjs`, caricata prima di Framework
 * nel build, vieta ogni richiesta al registro npm e ogni download diverso dalla
 * versione bloccata, e verifica lo sha256 dei byte scaricati.
 *
 * Il file dei pin è versionato: non è una cache e non dipende dal runner.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const PINS_FILE = "npm-pins.json";
const VERSION = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$/;

/** `@scope/nome@1.2.3` o `nome@1.2.3` → { name, version } (null se non è una versione esatta). */
export function parseEntry(entry) {
  const at = entry.lastIndexOf("@");
  if (at <= 0) return null;
  const name = entry.slice(0, at);
  const version = entry.slice(at + 1);
  return VERSION.test(version) ? { name, version } : null;
}

/** Voci `nome@versione` di una cartella `_npm` (anche con scope). */
export function listVersions(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    if (entry.name.startsWith("@")) {
      for (const sub of readdirSync(join(dir, entry.name), { withFileTypes: true })) {
        if (sub.isDirectory()) out.push(`${entry.name}/${sub.name}`);
      }
    } else out.push(entry.name);
  }
  return out.sort();
}

export function readPins(root = ROOT) {
  const file = join(root, PINS_FILE);
  if (!existsSync(file)) throw new Error(`${PINS_FILE} assente: versioni npm non bloccate (R-11)`);
  const doc = JSON.parse(readFileSync(file, "utf-8"));
  const packages = doc.packages ?? {};
  for (const [name, version] of Object.entries(packages)) {
    if (!VERSION.test(String(version))) throw new Error(`${PINS_FILE}: ${name} non ha una versione esatta (${version})`);
  }
  return packages;
}

const cacheDir = (root) => join(root, "src", ".observablehq", "cache", "_npm");

/**
 * Cartella npm pulita e isolata per il build: si svuota del tutto (nessun byte
 * di build precedenti, anche alle versioni bloccate, può essere riusato senza
 * verifica) e si dichiarano solo le versioni bloccate, come cartelle vuote.
 * Ogni file npm del build viene quindi scaricato sotto la guardia
 * (`npm-guard.mjs`), che ne verifica lo sha256.
 */
export function seed(root = ROOT) {
  const pins = readPins(root);
  const dir = cacheDir(root);
  const removed = listVersions(dir).length;
  rmSync(dir, { recursive: true, force: true });
  for (const [name, version] of Object.entries(pins)) mkdirSync(join(dir, `${name}@${version}`), { recursive: true });
  return { pinned: Object.keys(pins).length, removed };
}

function unpinned(entries, pins, where) {
  const errors = [];
  for (const entry of entries) {
    const parsed = parseEntry(entry);
    if (!parsed) errors.push(`npm (${where}): ${entry} senza versione esatta`);
    else if (!(parsed.name in pins)) errors.push(`npm (${where}): ${entry} non bloccato in ${PINS_FILE}`);
    else if (pins[parsed.name] !== parsed.version) errors.push(`npm (${where}): ${entry} diverso dalla versione bloccata ${pins[parsed.name]}`);
  }
  return errors;
}

/** Errori: versioni risolte o pubblicate dal build diverse da quelle bloccate. */
export function verify(dist, root = ROOT) {
  const pins = readPins(root);
  return [
    ...unpinned(listVersions(cacheDir(root)), pins, "risolte dal build"),
    ...unpinned(listVersions(join(dist, "_npm")), pins, "dist"),
  ];
}

/** sha256 dei byte scaricati da jsDelivr, per specificatore (`nome@versione/percorso`). */
export function readIntegrity(root = ROOT) {
  return JSON.parse(readFileSync(join(root, PINS_FILE), "utf-8")).integrity ?? {};
}

/** Pin dalle versioni risolte da un build non bloccato, con l'integrità registrata. */
export function update(root = ROOT, integrity = null) {
  const packages = {};
  for (const entry of listVersions(cacheDir(root))) {
    const parsed = parseEntry(entry);
    if (!parsed) throw new Error(`npm: ${entry} senza versione esatta`);
    if (packages[parsed.name] && packages[parsed.name] !== parsed.version) {
      throw new Error(`npm: ${parsed.name} in due versioni (${packages[parsed.name]}, ${parsed.version})`);
    }
    packages[parsed.name] = parsed.version;
  }
  if (!Object.keys(packages).length) throw new Error("nessuna versione risolta: eseguire prima un build");
  const doc = {
    $comment: "Versioni bloccate degli import npm: del sito e sha256 dei byte scaricati da jsDelivr (R-11). Aggiornare con npm run npm-pins:record (docs/snapshots.md), mai a mano.",
    packages: Object.fromEntries(Object.entries(packages).sort(([a], [b]) => a.localeCompare(b))),
  };
  if (integrity) {
    const unknown = Object.keys(integrity).filter((spec) => {
      const at = spec.indexOf("@", 1);
      const name = spec.slice(0, at);
      const version = spec.slice(at + 1).split("/")[0];
      return packages[name] !== version;
    });
    if (unknown.length) throw new Error(`integrità registrata per versioni non risolte: ${unknown.slice(0, 3).join(", ")}`);
    doc.integrity = Object.fromEntries(Object.entries(integrity).sort(([a], [b]) => a.localeCompare(b)));
  }
  writeFileSync(join(root, PINS_FILE), `${JSON.stringify(doc, null, 2)}\n`, "utf-8");
  return doc.packages;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, target] = process.argv.slice(2);
  try {
    if (command === "seed") {
      const { pinned, removed } = seed();
      console.log(`✓ npm-pins: ${pinned} versioni bloccate${removed ? `, ${removed} non bloccate tolte` : ""}`);
    } else if (command === "verify") {
      if (!target) throw new Error("uso: verify <dist>");
      const errors = verify(resolve(target));
      if (errors.length) {
        const inActions = process.env.GITHUB_ACTIONS === "true";
        for (const message of errors) console.error(inActions ? `::error::${message}` : `✗ ${message}`);
        console.error("Versioni npm non bloccate (R-11): verificare e aggiornare con npm run npm-pins:record.");
        process.exit(1);
      }
      console.log("✓ npm-pins: tutti gli import npm: alla versione bloccata");
    } else if (command === "record") {
      // Build non bloccato da cartella delle versioni vuota, con registrazione dei download.
      rmSync(cacheDir(ROOT), { recursive: true, force: true });
      const log = join(mkdtempSync(join(tmpdir(), "npm-pins-")), "recorded.json");
      const observable = join(ROOT, "node_modules", "@observablehq", "framework", "dist", "bin", "observable.js");
      execFileSync(process.execPath, ["--import", "./scripts/npm-guard.mjs", observable, "build"], {
        cwd: ROOT,
        stdio: "inherit",
        env: { ...process.env, DCL_NPM_GUARD: "record", DCL_NPM_GUARD_LOG: log },
      });
      const packages = update(ROOT, JSON.parse(readFileSync(log, "utf-8")));
      console.log(`✓ ${PINS_FILE}: ${Object.keys(packages).length} pacchetti, integrità registrata`);
    } else if (command === "update") {
      const packages = update();
      console.log(`✓ ${PINS_FILE}: ${Object.keys(packages).length} pacchetti`);
    } else {
      throw new Error("comandi: seed · verify <dist> · record · update");
    }
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exit(1);
  }
}
