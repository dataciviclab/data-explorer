/**
 * i18n.test.mjs — U-05 (D-G). Lotto 1: dizionario, rotte, lingua dall'URL,
 * shell bilingue, selettore, `lang` del documento, formattazione, homepage EN.
 * Lotto 2: pagine istituzionali inglesi (about, collaborations, community,
 * contacts, methodology).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { LOCALE_STORAGE_KEY, intlLocale, localeFromPath } from "../src/import/i18n/locale.js";
import { ROUTE_TABLE, counterpartHref, localizedHref, normalizeRoutePath, publishedEnglishPaths, resolveRoute } from "../src/import/i18n/routes.js";
import { STRINGS, flatKeys, italianMarker, t } from "../src/import/i18n/strings.js";
import { ROUTES, languageSwitcher, renderShellFooter, renderShellHeader, routesFor, shellScript } from "../scripts/shell.mjs";
import { fixDocument, langForFile } from "../scripts/postbuild-html.mjs";
import { euro, euroCompact, num, numFix, pct } from "../src/import/format-utils.js";
import { HOME_TEXT, homeKpis } from "../src/import/home.js";
import { NEUTRAL_HOME } from "./i18n-neutral.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const leaves = (node, prefix = "") => Object.entries(node).flatMap(([k, v]) =>
  v && typeof v === "object" ? leaves(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]);

describe("dizionario IT/EN", () => {
  it("le due lingue hanno le stesse chiavi", () => {
    assert.deepEqual(flatKeys(STRINGS.en).sort(), flatKeys(STRINGS.it).sort());
    assert.deepEqual(Object.keys(HOME_TEXT.en).sort(), Object.keys(HOME_TEXT.it).sort());
  });
  it("nessun valore vuoto e chiave mancante = errore", () => {
    for (const locale of ["it", "en"]) {
      for (const [key, value] of leaves(STRINGS[locale])) assert.ok(String(value).trim(), `${locale}:${key}`);
    }
    assert.throws(() => t("en", "text.nonEsiste"), /chiave mancante/);
  });
});

describe("lingua dall'URL", () => {
  it("solo /en e /en/… sono in inglese", () => {
    for (const p of ["/en", "/en/", "/en/index", "/en/index.html", "/en/about"]) assert.equal(localeFromPath(p), "en", p);
    for (const p of ["/", "/index", "/entrate", "/catalogo", "/dataset/en", "/enti"]) assert.equal(localeFromPath(p), "it", p);
  });
  it("Intl: it-IT e en-GB, chiave di preferenza del prototipo", () => {
    assert.equal(intlLocale("it"), "it-IT");
    assert.equal(intlLocale("en"), "en-GB");
    assert.equal(intlLocale("fr"), "it-IT");
    assert.equal(LOCALE_STORAGE_KEY, "dcl-locale");
  });
});

describe("tabella unica delle rotte", () => {
  it("URL italiani invariati, segmenti inglesi del prototipo e di D-G", () => {
    const by = Object.fromEntries(ROUTE_TABLE.map((r) => [r.id, r]));
    assert.equal(by.home.it, "/");
    assert.equal(by.explorer.en, "/en/explore");
    assert.equal(by.catalog.en, "/en/catalog");
    assert.equal(by.themes.en, "/en/themes/:slug");
    assert.equal(by["data-card"].en, "/en/data-cards/:slug");
    assert.equal(by.dataset.en, null);
  });
  it("una pagina EN esiste solo per le rotte tradotte, e ogni rotta tradotta ha la sua pagina", () => {
    const enDir = join(ROOT, "src/en");
    const files = existsSync(enDir)
      ? readdirSync(enDir, { recursive: true }).filter((f) => /\.md(\.js)?$/.test(String(f))).map((f) => String(f).split(sep).join("/"))
      : [];
    // Anche i page loader (`.md.js`, template condivisi del lotto 3) sono pagine.
    const pathOf = (f) => `/en/${f.replace(/\.md(\.js)?$/, "").replace(/(^|\/)index$/, "$1")}`;
    const published = publishedEnglishPaths();
    // Le pagine parametriche (`[slug]`) stanno nella tabella come `:slug` e
    // non sono in `publishedEnglishPaths`: si confrontano a parte.
    const isParam = (f) => /\[[^\]]+\]/.test(f);
    // Rotte tradotte per slug (lotto 4, guide): una pagina per slug elencato.
    const perSlug = ROUTE_TABLE.filter((r) => r.translated && r.slugs).flatMap((r) => r.slugs.map((slug) => r.en.replace(":slug", slug)));
    assert.deepEqual(files.filter((f) => !isParam(f)).map(pathOf).sort(), [...published, ...perSlug].sort());
    const paramRoutes = files.filter(isParam).map((f) => pathOf(f).replace(/\[([^\]]+)\]/g, ":$1"));
    const translatedParam = ROUTE_TABLE.filter((r) => r.translated && !r.slugs && r.en?.includes("/:")).map((r) => r.en);
    assert.deepEqual(paramRoutes.sort(), translatedParam.sort());
    for (const route of ROUTE_TABLE.filter((r) => !r.translated)) {
      assert.ok(!files.some((f) => !isParam(f) && resolveRoute(pathOf(f))?.route.id === route.id), route.id);
    }
  });
  it("/en, /en/, /en/index e /en/index.html sono la stessa pagina", () => {
    for (const p of ["/en", "/en/", "/en/index", "/en/index.html", "/en?x=1", "/en/#top"]) {
      assert.equal(normalizeRoutePath(p), "/en/", p);
      assert.deepEqual([resolveRoute(p)?.route.id, resolveRoute(p)?.locale], ["home", "en"], p);
      assert.equal(counterpartHref(p, "it"), "/", p);
      assert.equal(localeFromPath(p.split(/[?#]/)[0]), "en", p);
    }
    for (const p of ["/", "/index", "/index.html"]) {
      assert.equal(normalizeRoutePath(p), "/", p);
      assert.equal(counterpartHref(p, "en"), "/en/", p);
    }
    assert.equal(normalizeRoutePath("/progetti/index"), "/progetti/");
    for (const p of ["/en", "/en/index.html"]) {
      assert.deepEqual(renderShellHeader({ path: p }).match(/<a class="dcl-brand"[^>]*>/)[0], '<a class="dcl-brand" href="/en/" aria-label="DataCivicLab Homepage" aria-current="page">', p);
    }
  });
  it("stessa pagina nell'altra lingua solo se tradotta", () => {
    assert.equal(counterpartHref("/index", "en"), "/en/");
    assert.equal(counterpartHref("/en/index", "it"), "/");
    // Lotto 3, blocco 1: Esplora e Catalogo tradotti.
    assert.equal(counterpartHref("/catalogo", "en"), "/en/catalog");
    assert.equal(counterpartHref("/en/explore", "it"), "/esplora");
    // Lotto 4: indice della documentazione e guide tradotte, le altre no.
    assert.equal(counterpartHref("/metodo/documentazione/", "en"), "/en/methodology/documentation/");
    assert.equal(counterpartHref("/metodo/documentazione/glossario", "en"), "/en/methodology/documentation/glossario");
    assert.equal(counterpartHref("/metodo/documentazione/guida-di-prova", "en"), null);
    // Blocco 3: progetti tradotti, salvo il segnaposto solo italiano.
    assert.equal(counterpartHref("/progetti/", "en"), "/en/projects/");
    assert.equal(counterpartHref("/progetti/ecosistema", "en"), null);
    // Blocco 2.1: pagine tematiche tradotte (slug invariato).
    assert.equal(counterpartHref("/temi/salute", "en"), "/en/themes/salute");
    // Blocco 2.2: schede dataset tradotte.
    assert.equal(counterpartHref("/schede/entrate-stato", "en"), "/en/data-cards/entrate-stato");
    assert.equal(counterpartHref("/dataset/farmacie", "en"), null);
    assert.equal(counterpartHref("/pagina-sconosciuta", "en"), null);
  });
  it("in inglese le pagine non tradotte sono collegate in italiano con hreflang", () => {
    assert.deepEqual(localizedHref("dataset", "en", { slug: "farmacie" }), { href: "/dataset/farmacie", hreflang: "it" });
    assert.deepEqual(localizedHref("documentation-guide", "en", { slug: "guida-di-prova" }), { href: "/metodo/documentazione/guida-di-prova", hreflang: "it" });
    assert.deepEqual(localizedHref("documentation-guide", "en", { slug: "glossario" }), { href: "/en/methodology/documentation/glossario", hreflang: "en" });
    assert.deepEqual(localizedHref("catalog", "en"), { href: "/en/catalog", hreflang: "en" });
    assert.deepEqual(localizedHref("home", "en"), { href: "/en/", hreflang: "en" });
    assert.deepEqual(localizedHref("catalog", "it"), { href: "/catalogo", hreflang: "it" });
  });
});

describe("shell bilingue", () => {
  const enHeader = renderShellHeader({ path: "/en/index", title: "DataCivicLab" });
  const enFooter = renderShellFooter({ path: "/en/index", updatedAt: "2026-12-01", searchItems: [] });
  const enShell = enHeader + enFooter;

  it("rotte italiane identiche a quelle pubblicate (U-03)", () => {
    assert.deepEqual(routesFor("it"), {
      home: { href: "/", label: "DataCivicLab" },
      explorer: { href: "/esplora", label: "Esplora", match: ["/esplora", "/catalogo", "/temi", "/dataset", "/schede", "/cross-views", "/visualizzazioni"] },
      catalog: { href: "/catalogo", label: "Catalogo dataset", match: ["/catalogo"] },
      observatories: { href: "/osservatori", label: "Osservatori", match: ["/osservatori"] },
      visualizations: { href: "/visualizzazioni", label: "Visualizzazioni", match: ["/visualizzazioni"] },
      projects: { href: "/progetti/", label: "Progetti", match: ["/progetti"] },
      methodology: { href: "/metodo/", label: "Metodo", match: ["/metodo"] },
      collaborations: { href: "/collaborazioni", label: "Collaborazioni", match: ["/collaborazioni"] },
      about: { href: "/chi-siamo", label: "Chi siamo e team", match: ["/chi-siamo"] },
      community: { href: "/community", label: "Community open source", match: ["/community"] },
      documentation: { href: "/metodo/documentazione/", label: "Documentazione tecnica", match: ["/metodo/documentazione"] },
      contacts: { href: "/contatti", label: "Contatti e Domanda civica", match: ["/contatti"] },
      labOps: { href: null, label: "Lab Ops", pending: "Strumenti tecnici del laboratorio", pendingLabel: "· non disponibile" },
    });
    assert.deepEqual(ROUTES, routesFor("it"));
  });

  it("nessuna stringa d'interfaccia italiana nella shell inglese", () => {
    const en = Object.fromEntries(leaves(STRINGS.en));
    const leaked = leaves(STRINGS.it)
      .filter(([key, value]) => value !== en[key] && String(value).length > 3)
      .filter(([, value]) => enShell.includes(String(value)));
    assert.deepEqual(leaked, []);
  });

  it("selettore: link reale alla stessa pagina, lingua corrente marcata, target invariati", () => {
    assert.match(enHeader, /<a class="dcl-lang-btn" href="\/" hreflang="it" lang="it" title="Italiano" data-dcl-lang="it">it<\/a>/);
    assert.match(enHeader, /<span class="dcl-lang-btn" aria-current="true" lang="en" title="English">en<\/span>/);
    assert.match(enHeader, /role="group" aria-label="Language"/);
    assert.match(languageSwitcher("/index"), /<a class="dcl-lang-btn" href="\/en\/" hreflang="en" lang="en" title="English" data-dcl-lang="en">en<\/a>/);
    assert.match(languageSwitcher("/catalogo"), /<a class="dcl-lang-btn" href="\/en\/catalog" hreflang="en" lang="en" title="English" data-dcl-lang="en">en<\/a>/);
    assert.match(languageSwitcher("/metodo/documentazione/guida-di-prova"), /class="dcl-lang-btn is-pending" lang="en"/);
    assert.match(languageSwitcher("/metodo/documentazione/"), /<a class="dcl-lang-btn" href="\/en\/methodology\/documentation\/" hreflang="en"/);
  });

  it("lockup e navigazione: home inglese, pagine non tradotte in italiano con hreflang", () => {
    assert.match(enHeader, /<a class="dcl-brand" href="\/en\/" aria-label="DataCivicLab Homepage" aria-current="page">/);
    const it = italianMarker("en").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // Lotto 3: Explore (blocco 1) e Projects (blocco 3) sono tradotte; lotto 4:
    // anche la documentazione tecnica (menu del Lab).
    assert.match(enHeader, /<a class="dcl-nav-link" href="\/en\/explore">Explore<\/a>/);
    assert.match(enHeader, /<a class="dcl-nav-link" href="\/en\/projects\/">Projects<\/a>/);
    assert.match(enHeader, /<a class="dcl-lab-item" href="\/en\/methodology\/documentation\/"><span class="dcl-lab-title">Technical documentation<\/span>/);
    assert.ok(it.length > 0);
    // Lotto 2: Contatti è tradotta, la CTA porta alla pagina inglese senza marcatore.
    assert.match(enHeader, /<a class="dcl-cta" href="\/en\/contacts">Ask a question<\/a>/);
    assert.match(enHeader, /<a class="dcl-nav-link" href="\/en\/observatories">Observatories<\/a>/);
    assert.match(enHeader, /title="The Lab&#39;s technical tools"><span><span class="dcl-pending-name">Lab Ops<\/span> <span class="dcl-pending-label">· not available<\/span>/);
    assert.match(enFooter, /<a class="dcl-foot-lockup" href="\/en\/">/);
    assert.doesNotMatch(enShell, /aria-current="page"[^>]*hreflang="it"|hreflang="it"[^>]*aria-current="page"/);
  });

  it("ogni link verso una pagina italiana ha « · IT» visibile e il testo per gli screen reader", () => {
    const links = [...enShell.matchAll(/<a [^>]*hreflang="it"[^>]*>[\s\S]*?<\/a>/g)].map((m) => m[0])
      .filter((a) => !a.includes("dcl-lang-btn"));
    // Lotto 4: con la documentazione tradotta la shell inglese non ha più link
    // verso pagine italiane; se ne torna uno, deve avere il marcatore.
    assert.equal(links.length, 0, String(links.length));
    for (const a of links) {
      assert.match(a, /<span class="dcl-pending-label" aria-hidden="true">· IT<\/span><span class="dcl-sr-only"> \(in Italian\)<\/span>/, a);
    }
    assert.equal(italianMarker("it"), "");
    // Nessun marcatore «IT» nella shell italiana (la regione di stato della ricerca, B11, usa dcl-sr-only ma non è un marcatore).
    assert.doesNotMatch(renderShellHeader({ path: "/" }) + renderShellFooter({ path: "/" }), /<span class="dcl-sr-only"> \(in |· IT</);
  });

  it("selettore: 44×44 px sotto i 1024 px come gli altri target R-06", () => {
    const css = readFileSync(join(ROOT, "src/shell.css"), "utf-8");
    const block = css.match(/@media \(max-width: 1023\.98px\) \{\s*\/\* Barra di servizio a 44 px[\s\S]*?\n\}/)[0];
    assert.match(block, /\.dcl-shell \.dcl-lang-btn \{\s*min-width: 44px;\s*min-height: 44px;/);
  });

  it("script della shell inglese valido, salva la preferenza e marca i risultati italiani per voce (lotto 5)", () => {
    const script = shellScript("en");
    assert.doesNotThrow(() => new Function(script.replace(/^<script>/, "").replace(/<\/script>$/, "")));
    assert.match(script, /"langKey":"dcl-locale"/);
    assert.doesNotMatch(script, /contentLang/);
    assert.ok(script.includes(JSON.stringify(italianMarker("en")).slice(1, -1)), "marcatore nei risultati");
    assert.match(script, /'<span lang="'\+UI\.lang\+'">'\+UI\.itMarker\+'<\/span>'/);
    // Lotto 5: hreflang dalla lingua della destinazione di ogni voce (it[6]) e di ogni link (l[2]).
    assert.match(script, /hreflang="'\+it\[6\]\+'"/);
    assert.match(script, /hreflang="'\+l\[2\]\+'"/);
    assert.doesNotMatch(shellScript("it"), /· IT|in Italian/);
    assert.match(script, /localStorage\.setItem\(UI\.langKey,a\.getAttribute\("data-dcl-lang"\)\)/);
    assert.doesNotMatch(script, /location\.(replace|assign|href\s*=)/);
  });
});

describe("lang del documento", () => {
  it("dal percorso del file del build", () => {
    assert.equal(langForFile(["en", "index.html"].join(sep)), "en");
    assert.equal(langForFile("index.html"), "it");
    assert.equal(langForFile("entrate.html"), "it");
    assert.match(fixDocument("<html><head></head></html>", "en"), /^<html lang="en">/);
    assert.match(fixDocument("<html><head></head></html>"), /^<html lang="it">/);
  });
});

describe("formattazione per lingua", () => {
  it("italiano invariato, inglese en-GB", () => {
    assert.equal(num(1234567), "1.234.567");
    assert.equal(num(1234567, "en"), "1,234,567");
    assert.equal(numFix(3.14159, 2, "en"), "3.14");
    assert.equal(pct(75.8, 1, "en"), "75.8%");
    assert.equal(euro(12345), "€ 12.345");
    assert.equal(euro(12345, "en"), "€12,345");
    assert.equal(euroCompact(2.5e9), "€ 2,5 Mld");
    assert.equal(euroCompact(2.5e9, "en"), "€2.5bn");
  });
  it("KPI della homepage nelle due lingue", () => {
    const catalog = { total: 1200, published: 45, incubating: 1100, datasets: [{ has_page: true }] };
    const projects = { projects: [{ status: "active" }, { status: "reference" }] };
    assert.equal(homeKpis(catalog, projects, undefined)[3].population, "45 pubblicati · 1100 in incubazione · 1 pagine Explorer");
    assert.equal(homeKpis(catalog, projects, undefined, "en")[3].population, "45 published · 1,100 incubating · 1 Explorer pages");
    assert.equal(homeKpis(catalog, projects, undefined, "en")[3].value, "1,200");
  });
});

describe("homepage inglese", () => {
  const strip = (s) => s.replace(/^---[\s\S]*?---/, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/```js[\s\S]*?```/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const segments = (file) => {
    const s = strip(readFileSync(join(ROOT, file), "utf-8"));
    const text = s.split(/<[^>]+>/).map((x) => x.trim()).filter(Boolean);
    const attrs = [...s.matchAll(/(?:title|aria-label|placeholder)="([^"]+)"/g)].map((m) => m[1]);
    return new Set([...text, ...attrs]);
  };
  // Allowlist documentata e condivisa: tests/i18n-neutral.mjs.
  const NEUTRAL = NEUTRAL_HOME;

  it("stessa struttura della homepage italiana, nessun testo italiano visibile", () => {
    const it = segments("src/index.md");
    const en = segments("src/en/index.md");
    assert.deepEqual([...it].filter((x) => en.has(x) && !NEUTRAL.has(x)), []);
    const tags = (file) => (readFileSync(join(ROOT, file), "utf-8").match(/<(section|h1|h2|h3)\b/g) || []).join(",");
    assert.equal(tags("src/en/index.md"), tags("src/index.md"));
  });

  it("link della homepage dalla tabella delle rotte: href statico = localizedHref", () => {
    const md = readFileSync(join(ROOT, "src/en/index.md"), "utf-8");
    const links = [...md.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)];
    assert.ok(links.length >= 8);
    for (const [tag, href] of links) {
      const id = tag.match(/data-dcl-route="([^"]+)"/)?.[1];
      assert.ok(id, `link senza data-dcl-route: ${tag}`);
      const expected = localizedHref(id, "en");
      assert.equal(href, expected.href, tag);
      // Pagina inglese: nessun hreflang (stessa lingua, come applyRouteLinks).
      if (expected.hreflang === "en") assert.doesNotMatch(tag, /hreflang=/, tag);
      else assert.match(tag, new RegExp(`hreflang="${expected.hreflang}"`), tag);
    }
  });

  it("stessi dati e stesso modulo, lingua esplicita, link italiani marcati", () => {
    const md = readFileSync(join(ROOT, "src/en/index.md"), "utf-8");
    assert.match(md, /import \{mountHome\} from "\.\.\/import\/home\.js";/);
    assert.match(md, /mountHome\(\{catalog, projects, geo, observatory, cards: FileAttachment\("\.\.\/data\/cards\.json"\)\.json\(\), locale: "en"\}\);/);
    for (const href of [...md.matchAll(/<a [^>]*href="(\/[^"]*)"[^>]*>/g)]) {
      if (!href[1].startsWith("/en")) assert.match(href[0], /hreflang="it"/, href[0]);
    }
    // DE#382: fallback condizionale, i campi `*_en` si usano dove esistono.
    assert.match(md, /shown in their original language unless an English translation is available/);
  });
});

