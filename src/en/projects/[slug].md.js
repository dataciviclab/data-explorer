// Page loader di /en/projects/:slug (U-05 lotto 3, B3): template della pagina
// progetto in inglese. Framework passa lo slug come `--slug=<slug>` (rotta
// parametrica, OF 1.13); i dati vengono da src/data/projects.json, installato
// dallo snapshot o generato da ensure-projects (`dev:loaders`). L'italiano
// resta la pagina generata dal job dati (src/progetti/<slug>.md).
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { emit } from "../../import/pages/page-kit.js";
import { renderProjectPage } from "../../import/pages/project.js";

const root = new URL("../../../", import.meta.url);
const { values } = parseArgs({ options: { slug: { type: "string" } }, strict: false });
const slug = String(values.slug ?? "");
let doc;
try {
  doc = JSON.parse(readFileSync(new URL("src/data/projects.json", root), "utf-8"));
} catch (error) {
  throw new Error(`/en/projects/${slug}: src/data/projects.json assente o illeggibile (installare lo snapshot o usare dev:loaders): ${error.message}`);
}
const project = (doc.projects || []).find((p) => p.slug === slug);
if (!project) throw new Error(`/en/projects/${slug}: progetto assente da src/data/projects.json`);
// Dominio pubblico dal CNAME, come site_url() di scripts/build_projects.py.
let host = "";
try {
  host = readFileSync(new URL("static/CNAME", root), "utf-8").trim();
} catch {
  host = "";
}
emit(renderProjectPage(project, "en", host ? `https://${host}` : ""));
