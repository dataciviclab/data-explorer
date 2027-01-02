/**
 * crawl-url-map.mjs - crawl HTTP locale del build contro la mappa URL (U-04, R-02).
 *
 * Serve dist/observable con un server statico locale (nessuna rete, nessun redirect)
 * e per ogni URL della mappa verifica:
 *   - l'URL storico (`from`): oggi risponde?
 *   - la destinazione (`to`): risponde 200?
 *   - i link interni delle pagine di destinazione: nessuno rotto.
 *
 * Classi: funzionante | redirect-candidato | dipendente | errore.
 * Non attiva redirect e non tocca host o DNS (U-08). Esce con 1 se una destinazione manca.
 *
 * Uso: node scripts/crawl-url-map.mjs --map <URL_MAP.json> [--dist dist/observable] [--json]
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, extname, isAbsolute, join, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".xml": "application/xml",
};

/** `file` sta dentro `dir`, dopo aver seguito i collegamenti (symlink e junction)? */
function dentro(dir, file) {
  const rel = relative(realpathSync(dir), realpathSync(file));
  return rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/**
 * File servito per un percorso, con la semantica di un host statico "clean URLs".
 * `null` se manca o se il percorso reale esce da `dist`. Un percorso codificato
 * male lancia `URIError`: il server risponde 400.
 */
export function resolveFile(dist, urlPath) {
  const clean = decodeURIComponent(urlPath.split(/[?#]/)[0]);
  const rel = normalize(clean).replace(/^([/\\])+/, "");
  const base = join(dist, rel);
  const isFile = (p) => existsSync(p) && statSync(p).isFile() && dentro(dist, p);
  if (clean.endsWith("/") || clean === "") {
    return isFile(join(base, "index.html")) ? join(base, "index.html") : null;
  }
  if (isFile(base)) return base;
  if (isFile(`${base}.html`)) return `${base}.html`;
  if (isFile(join(base, "index.html"))) return join(base, "index.html");
  return null;
}

export function startServer(dist) {
  const server = createServer((req, res) => {
    // Un'eccezione qui fermerebbe il processo di chi usa il server.
    const rispondi = (codice, tipo, corpo) => {
      res.writeHead(codice, { "content-type": tipo });
      res.end(corpo);
    };
    try {
      const file = resolveFile(dist, req.url || "/");
      if (!file) return rispondi(404, TYPES[".html"], "not found");
      return rispondi(200, TYPES[extname(file)] || "application/octet-stream", readFileSync(file));
    } catch (e) {
      return e instanceof URIError ? rispondi(400, TYPES[".html"], "bad request") : rispondi(500, TYPES[".html"], "internal error");
    }
  });
  return new Promise((ok, ko) => {
    server.once("error", ko);
    server.listen(0, "127.0.0.1", () => ok(server));
  });
}

/** Classifica una voce della mappa dai due codici HTTP osservati. */
export function classify(entry, fromStatus, toStatus) {
  if (toStatus !== 200) return "errore";
  if (Array.isArray(entry.dependsOn) && entry.dependsOn.length) return "dipendente";
  return fromStatus === 200 ? "funzionante" : "redirect-candidato";
}

/** Link interni (href assoluti di sito) di una pagina HTML. Ignora i template JS (`${...}`) nel codice inline. */
export function internalLinks(html) {
  const out = new Set();
  for (const m of html.matchAll(/href="(\/[^"#?]*)/g)) {
    if (!m[1].startsWith("//") && !m[1].includes("${")) out.add(m[1]);
  }
  return [...out];
}

async function status(base, path) {
  const res = await fetch(`${base}${encodeURI(path)}`);
  const body = res.status === 200 ? await res.text() : "";
  return { code: res.status, body };
}

export async function crawl(map, dist) {
  const server = await startServer(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const rows = [];
    const brokenLinks = new Map();
    for (const entry of map.entries) {
      const from = await status(base, entry.from);
      const to = await status(base, entry.to);
      const cls = classify(entry, from.code, to.code);
      rows.push({
        from: entry.from,
        to: entry.to,
        status: entry.status,
        fromStatus: from.code,
        toStatus: to.code,
        class: cls,
        slashOnly: from.code !== 200 && entry.from.replace(/\/$/, "") === entry.to,
      });
      if (to.code === 200) {
        for (const link of internalLinks(to.body)) {
          if (brokenLinks.has(link)) continue;
          if ((await status(base, link)).code !== 200) brokenLinks.set(link, entry.to);
        }
      }
    }
    return { rows, brokenLinks: [...brokenLinks].map(([link, page]) => ({ link, page })) };
  } finally {
    server.close();
  }
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
}

if (isMain()) {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const mapPath = arg("--map") || process.env.URL_MAP;
  const dist = resolve(arg("--dist") || join(ROOT, "dist/observable"));
  if (!mapPath || !existsSync(mapPath)) {
    console.error("mappa assente: usa --map <URL_MAP.json> o la variabile URL_MAP");
    process.exit(2);
  }
  if (!existsSync(dist)) {
    console.error("dist/observable assente: esegui prima la build");
    process.exit(2);
  }
  const map = JSON.parse(readFileSync(mapPath, "utf-8"));
  const { rows, brokenLinks } = await crawl(map, dist);
  const count = (c) => rows.filter((r) => r.class === c).length;
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify({ rows, brokenLinks }, null, 2));
  } else {
    for (const r of rows.filter((x) => x.class !== "funzionante")) {
      const note = r.slashOnly ? " (solo slash finale)" : "";
      console.log(`${r.class.padEnd(19)} ${r.from} -> ${r.to} [${r.fromStatus}/${r.toStatus}]${note}`);
    }
  }
  console.log(
    `\nURL ${rows.length}: funzionanti ${count("funzionante")}, redirect candidati ${count("redirect-candidato")} ` +
      `(di cui solo slash ${rows.filter((r) => r.class === "redirect-candidato" && r.slashOnly).length}), ` +
      `dipendenti ${count("dipendente")}, errori ${count("errore")}; link interni rotti ${brokenLinks.length}`
  );
  for (const b of brokenLinks) console.log(`  link rotto ${b.link} (in ${b.page})`);
  process.exit(count("errore") || brokenLinks.length ? 1 : 0);
}
