/**
 * ensure-projects.mjs — genera progetti e pagine se assenti o stantii.
 *
 * `src/data/projects.json` e `src/progetti/<slug>.md` sono artefatti
 * (gitignored). Questo hook rende ermetici build/dev/preview da un clone
 * pulito, senza rigenerare quando gli artefatti esistono e sono aggiornati.
 *
 * Stantio = generato da input locali diversi da quelli attuali. Gli input sono
 * i file versionati da cui dipendono gli artefatti: gli override editoriali
 * `catalog/projects/*.yml`, il modello `src/data/_projects.py`, il generatore
 * `scripts/build_projects.py` e `src/data/_registry.py`, che il generatore
 * importa per `load_registry` (review di #326). `lab_connectors.registry` resta
 * fuori: è una dipendenza esterna, non un file di questo repo. L'impronta
 * (sha256 dei contenuti, fine riga normalizzati) è scritta in
 * `src/data/projects.inputs.json` dopo ogni
 * generazione: niente date dei file, che dopo un checkout o un ripristino
 * della cache non dicono nulla. Si rigenera anche se manca una pagina per un
 * progetto di `projects.json` (caso della revisione di #326: un yml nuovo,
 * `progetto-pilota`, con un `projects.json` precedente → link rotto su /metodo).
 *
 * Il dato di ACB resta fuori dall'impronta: la sua freschezza è compito della
 * pipeline dati (U-02), non del build del sito.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
export const STAMP = "src/data/projects.inputs.json";

/** Input versionati da cui dipendono projects.json e le pagine generate. */
export function projectInputs(root = ROOT) {
  const dir = join(root, "catalog/projects");
  const yml = existsSync(dir)
    ? readdirSync(dir).filter((n) => n.endsWith(".yml") || n.endsWith(".yaml")).sort().map((n) => `catalog/projects/${n}`)
    : [];
  return [...yml, "src/data/_projects.py", "src/data/_registry.py", "scripts/build_projects.py"];
}

/** sha256 di percorsi e contenuti degli input, con fine riga LF (CRLF non cambia l'impronta). */
export function inputsFingerprint(root = ROOT) {
  const hash = createHash("sha256");
  for (const rel of projectInputs(root)) {
    const file = join(root, rel);
    const text = existsSync(file) ? readFileSync(file, "utf-8").replace(/\r\n/g, "\n") : "<assente>";
    hash.update(`${rel}\0${text}\0`);
  }
  return hash.digest("hex");
}

/** Motivo per rigenerare, o null se gli artefatti sono completi e aggiornati. */
export function staleReason(root = ROOT) {
  const data = join(root, "src/data/projects.json");
  if (!existsSync(data)) return "projects.json assente";
  let doc;
  try {
    doc = JSON.parse(readFileSync(data, "utf-8"));
  } catch {
    return "projects.json illeggibile";
  }
  const missing = (doc.projects || []).filter((p) => !existsSync(join(root, "src/progetti", `${p.slug}.md`)));
  if (missing.length) return `pagine mancanti: ${missing.map((p) => p.slug).join(", ")}`;
  const stamp = join(root, STAMP);
  if (!existsSync(stamp)) return "impronta degli input assente";
  let recorded;
  try {
    recorded = JSON.parse(readFileSync(stamp, "utf-8")).sha256;
  } catch {
    return "impronta degli input illeggibile";
  }
  return recorded === inputsFingerprint(root) ? null : "input cambiati dopo l'ultima generazione";
}

export function writeStamp(root = ROOT) {
  writeFileSync(join(root, STAMP), `${JSON.stringify({ sha256: inputsFingerprint(root), inputs: projectInputs(root) }, null, 1)}\n`, "utf-8");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const reason = staleReason();
  if (reason) {
    const [command, ...args] = (process.env.PYTHON3 || "python3").split(/\s+/);
    console.log(`progetti da rigenerare (${reason}): genero progetti e pagine…`);
    execFileSync(command, [...args, "scripts/build_projects.py"], { cwd: ROOT, stdio: "inherit" });
    writeStamp();
  }
}
