/**
 * write-sitemap.mjs — scrive dist/observable/sitemap.xml dalle pagine realmente costruite.
 *
 * Eseguito dopo `observable build` (script `build`). Parte dall'output, non dai sorgenti,
 * così include anche le route dinamiche (temi, schede, progetti, guide generate).
 * È l'indicizzazione minima di U-04; formato definitivo, meta e robots.txt sono di U-06.
 * Esclude le pagine noindex (segnaposto, come /progetti/ecosistema). Niente lastmod, robots.txt,
 * hreflang o JSON-LD: restano a U-06. L'host definitivo è deciso in U-08: fino ad allora DCL_SITE_URL o il dominio dell'Explorer.
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fixDist } from "./postbuild-html.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist/observable");
const EXCLUDE = new Set(["404"]);
const NOINDEX = /<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i;

/** Una pagina con meta robots noindex non entra in sitemap. */
export function isNoindex(html) {
  return NOINDEX.test(html);
}

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith("_") || e.name.startsWith(".")) return [];
    const full = join(dir, e.name);
    return e.isDirectory() ? walk(full) : e.name.endsWith(".html") ? [full] : [];
  });
}

/** Da percorso relativo del file .html a percorso pubblico. */
export function routeOf(relFile) {
  const rel = relFile.split(sep).join("/").replace(/\.html$/, "");
  if (EXCLUDE.has(rel)) return null;
  if (rel === "index") return "/";
  return rel.endsWith("/index") ? `/${rel.slice(0, -"index".length)}` : `/${rel}`;
}

export function sitemapXml(site, routes) {
  const base = site.replace(/\/+$/, "");
  const urls = [...new Set(routes)].sort().map((r) => `  <url><loc>${base}${r}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMain()) {
  if (!existsSync(DIST)) {
    console.error("dist/observable assente: esegui prima la build");
    process.exit(1);
  }
  // lang e zoom (R-06): attributi che Framework scrive fissi, vedi postbuild-html.mjs.
  const fixed = fixDist(DIST);
  console.log(`✓ lang e viewport: ${fixed.changed}/${fixed.files} HTML corretti`);
  const site = process.env.DCL_SITE_URL || "https://explorer.dataciviclab.org";
  const routes = walk(DIST)
    .filter((f) => !isNoindex(readFileSync(f, "utf-8")))
    .map((f) => routeOf(relative(DIST, f)))
    .filter(Boolean);
  writeFileSync(join(DIST, "sitemap.xml"), sitemapXml(site, routes), "utf-8");
  console.log(`✓ sitemap.xml: ${new Set(routes).size} URL (${site})`);
}
