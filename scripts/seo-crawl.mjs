#!/usr/bin/env node
/**
 * seo-crawl.mjs — crawl HTTP locale del sito costruito (U-06, PR A; D-U06-14).
 *
 * Serve `dist/observable` su 127.0.0.1 con una porta effimera (stesso server
 * statico di `crawl-url-map.mjs`, semantica «clean URLs» come GitHub Pages),
 * senza rete esterna, e fallisce solo nei sei casi concordati con Gabri
 * (platform-prototype#12):
 *
 *  1. link interni che non rispondono 200;
 *  2. hreflang non reciproci (o verso pagine che non rispondono 200);
 *  3. canonical mancante, duplicato, non auto-riferito o non raggiungibile;
 *  4. sitemap diversa dalle pagine indicizzabili costruite;
 *  5. pagine noindex in sitemap;
 *  6. `robots.txt` incoerente (assente, con blocchi, senza la sitemap).
 *
 * I rimandi dichiarati (`legacyRedirects`) hanno controlli propri: 200, noindex,
 * canonical e refresh sulla destinazione, fuori sitemap; nessuna pagina del sito
 * deve collegarsi a un rimando invece che alla pagina di arrivo.
 *
 * I link esterni sono ignorati. Gli altri controlli (coppie dichiarate ma
 * incoerenti, `lastmod`, idempotenza, inventario) sono del passo `seo.mjs` e dei
 * test unitari. Budget: ~30 s.
 *
 * Uso: node scripts/seo-crawl.mjs [--dist dist/observable] [--site https://…] [--json]
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse } from "parse5";

import { startServer } from "./crawl-url-map.mjs";
import { legacyRedirects } from "../src/import/i18n/routes.js";
import { DEFAULT_SITE, redirectProblems, routeOf, siteOrigin } from "./seo.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.name.startsWith("_") || e.name.startsWith(".")) return [];
    const full = join(dir, e.name);
    return e.isDirectory() ? walk(full) : e.name.endsWith(".html") ? [full] : [];
  });
}

function descendants(node, test, out = []) {
  for (const child of node.childNodes || []) {
    if (test(child)) out.push(child);
    descendants(child, test, out);
  }
  return out;
}
const attrsOf = (node) => Object.fromEntries((node.attrs || []).map((a) => [a.name, a.value]));

/** Elementi SEO del head e link `<a href>` del documento. */
export function pageFacts(html) {
  const doc = parse(html);
  const root = (doc.childNodes || []).find((n) => n.tagName === "html");
  const head = (root?.childNodes || []).find((n) => n.tagName === "head");
  const links = head ? descendants(head, (n) => n.tagName === "link").map(attrsOf) : [];
  const metas = head ? descendants(head, (n) => n.tagName === "meta").map(attrsOf) : [];
  const rel = (l) => String(l.rel || "").toLowerCase().split(/\s+/);
  return {
    canonicals: links.filter((l) => rel(l).includes("canonical")).map((l) => l.href),
    hreflang: links.filter((l) => rel(l).includes("alternate") && l.hreflang).map((l) => [l.hreflang, l.href]),
    noindex: metas.some(
      (m) => String(m.name || "").toLowerCase() === "robots" && String(m.content || "").toLowerCase().split(/[\s,]+/).includes("noindex")
    ),
    anchors: descendants(doc, (n) => n.tagName === "a").map((a) => attrsOf(a).href).filter((h) => typeof h === "string"),
  };
}

/**
 * Percorso locale di un href (relativo o assoluto sull'host del sito), `null` per
 * link esterni, ancore, `mailto:` e simili, o template JS non valutati.
 */
export function localPath(href, pageUrl, site) {
  const h = String(href).trim();
  if (!h || h.startsWith("#") || h.includes("${") || /^(mailto|tel|javascript|data):/i.test(h)) return null;
  let url;
  try {
    url = new URL(h, pageUrl);
  } catch {
    return null;
  }
  if (url.origin !== new URL(pageUrl).origin && url.origin !== site) return null;
  return decodeURI(url.pathname);
}

const sitemapLocs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));

/** Crawl completo. Restituisce `{ failures, stats }`; nessun fallimento = verde. */
export async function seoCrawl({ dist = join(ROOT, "dist/observable"), site = process.env.DCL_SITE_URL || DEFAULT_SITE, redirects = legacyRedirects() } = {}) {
  const origin = siteOrigin(site);
  const started = Date.now();
  const server = await startServer(dist);
  const base = `http://127.0.0.1:${server.address().port}`;
  const failures = [];
  const fail = (kind, detail) => failures.push({ kind, detail });
  const cache = new Map();
  const moved = new Map(redirects.map((r) => [r.from, r]));
  const get = async (path) => {
    if (!cache.has(path)) {
      const res = await fetch(`${base}${encodeURI(path)}`);
      cache.set(path, { code: res.status, body: res.status === 200 ? await res.text() : "" });
    }
    return cache.get(path);
  };
  const toLocal = (abs) => (abs.startsWith(`${origin}/`) || abs === origin ? decodeURI(abs.slice(origin.length) || "/") : null);

  try {
    // Pagine costruite e loro fatti (via HTTP, come le vedrebbe un crawler).
    const paths = walk(dist).map((f) => routeOf(relative(dist, f))).filter(Boolean).sort();
    const facts = new Map();
    for (const p of paths) {
      const r = await get(p);
      if (r.code !== 200) {
        fail("link interno non 200", `${p} → ${r.code}`);
        continue;
      }
      facts.set(p, pageFacts(r.body));
    }

    // 6. robots.txt
    const robots = await get("/robots.txt");
    if (robots.code !== 200) fail("robots incoerente", `/robots.txt → ${robots.code}`);
    else {
      if (/^\s*Disallow\s*:\s*\S/im.test(robots.body)) fail("robots incoerente", "Disallow presente: il noindex deve restare leggibile");
      if (!robots.body.split(/\r?\n/).includes(`Sitemap: ${origin}/sitemap.xml`)) fail("robots incoerente", "riga Sitemap assente o diversa");
    }

    // 4-5. sitemap = pagine indicizzabili; nessuna noindex in sitemap.
    const sm = await get("/sitemap.xml");
    const locs = sm.code === 200 ? sitemapLocs(sm.body) : [];
    if (sm.code !== 200) fail("sitemap diversa dalle pagine indicizzabili", `/sitemap.xml → ${sm.code}`);
    const inMap = new Set(locs.map(toLocal));
    if (inMap.has(null)) fail("sitemap diversa dalle pagine indicizzabili", "URL fuori dall'host del sito");
    if (inMap.size !== locs.length) fail("sitemap diversa dalle pagine indicizzabili", "URL ripetuti");
    for (const p of inMap) {
      if (!p) continue;
      if (!facts.has(p)) fail("sitemap diversa dalle pagine indicizzabili", `${p} in sitemap ma non costruita o non 200`);
      else if (facts.get(p).noindex) fail("noindex in sitemap", p);
    }
    for (const [p, f] of facts) {
      if (!f.noindex && !inMap.has(p)) fail("sitemap diversa dalle pagine indicizzabili", `${p} indicizzabile ma assente dalla sitemap`);
    }

    // 3. canonical; 2. hreflang reciproci.
    for (const [from, r] of moved) {
      if (!facts.has(from)) fail("rimando incoerente", `${from}: assente dal build`);
      else for (const m of redirectProblems((await get(from)).body, r, origin)) fail("rimando incoerente", `${from}: ${m}`);
      if (!facts.has(r.to) || moved.has(r.to)) fail("rimando incoerente", `${from} → ${r.to}: destinazione non costruita`);
    }
    for (const [p, f] of facts) {
      if (moved.has(p)) continue;
      if (f.canonicals.length === 0) fail("canonical mancante o duplicato", `${p}: nessun canonical`);
      else if (f.canonicals.length > 1) fail("canonical mancante o duplicato", `${p}: ${f.canonicals.length} canonical`);
      else {
        const target = toLocal(f.canonicals[0]);
        if (target !== p) fail("canonical mancante o duplicato", `${p}: canonical ${f.canonicals[0]} non auto-riferito`);
        else if ((await get(target)).code !== 200) fail("canonical mancante o duplicato", `${p}: canonical non 200`);
      }
      if (!f.hreflang.length) continue;
      const set = JSON.stringify([...f.hreflang].sort());
      if (!f.hreflang.some(([, href]) => toLocal(href) === p)) fail("hreflang non reciproci", `${p}: manca il riferimento a sé`);
      for (const [code, href] of f.hreflang) {
        const q = toLocal(href);
        if (!q || (await get(q)).code !== 200) {
          fail("hreflang non reciproci", `${p}: ${code} → ${href} non 200`);
          continue;
        }
        const other = facts.get(q);
        if (!other || JSON.stringify([...other.hreflang].sort()) !== set) fail("hreflang non reciproci", `${p} ↔ ${q}: insiemi diversi`);
      }
    }

    // 1. link interni (tutte le pagine, destinazioni uniche).
    const pageOf = new Map();
    for (const [p, f] of facts) {
      for (const href of f.anchors) {
        const q = localPath(href, `${origin}${encodeURI(p)}`, origin);
        if (moved.has(q) && !moved.has(p)) fail("link interno a un rimando", `${q} (in ${p})`);
        if (q && !pageOf.has(q)) pageOf.set(q, p);
      }
    }
    for (const [q, from] of [...pageOf].sort()) {
      const r = await get(q);
      if (r.code !== 200) fail("link interno non 200", `${q} → ${r.code} (in ${from})`);
    }

    return {
      failures,
      stats: { pages: facts.size, sitemap: locs.length, links: pageOf.size, requests: cache.size, seconds: (Date.now() - started) / 1000 },
    };
  } finally {
    server.close();
  }
}

function isMain() {
  return Boolean(process.argv[1]) && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
}

if (isMain()) {
  const arg = (name) => {
    const i = process.argv.indexOf(name);
    return i > -1 ? process.argv[i + 1] : undefined;
  };
  const dist = resolve(arg("--dist") || join(ROOT, "dist/observable"));
  if (!existsSync(dist)) {
    console.error("seo-crawl: dist/observable assente, esegui prima la build");
    process.exit(2);
  }
  const { failures, stats } = await seoCrawl({ dist, site: arg("--site") || process.env.DCL_SITE_URL || DEFAULT_SITE });
  if (process.argv.includes("--json")) console.log(JSON.stringify({ failures, stats }, null, 2));
  for (const f of failures) console.error(`✗ ${f.kind}: ${f.detail}`);
  console.log(
    `seo-crawl: ${stats.pages} pagine, ${stats.sitemap} URL in sitemap, ${stats.links} link interni, ` +
      `${stats.requests} richieste in ${stats.seconds.toFixed(1)} s; ${failures.length} errori`
  );
  process.exit(failures.length ? 1 : 0);
}
