/**
 * ensure-projects.mjs — genera progetti e pagine se assenti.
 *
 * `src/data/projects.json` e `src/progetti/<slug>.md` sono artefatti
 * (gitignored). Questo hook rende ermetici build/dev/preview da un clone
 * pulito, senza rigenerare quando gli artefatti esistono già.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const DATA = resolve(ROOT, "src/data/projects.json");
const PAGES = resolve(ROOT, "src/progetti");

const hasPages =
  existsSync(PAGES) &&
  readdirSync(PAGES).some((name) => name.endsWith(".md") && name !== "index.md");

if (!existsSync(DATA) || !hasPages) {
  const [command, ...args] = (process.env.PYTHON3 || "python3").split(/\s+/);
  console.log("progetti assenti: genero progetti e pagine…");
  execFileSync(command, [...args, "scripts/build_projects.py"], {
    cwd: ROOT,
    stdio: "inherit",
  });
}
