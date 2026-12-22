/**
 * U-05 lotto 3, blocco 3: indice e schede progetto in inglese (D-G).
 * Parità italiana (template della pagina progetto = pagine dello snapshot,
 * DOM dell'indice e della scheda), testi G3 e fallback marcato in inglese,
 * link dalla tabella delle rotte, rotte con la guardia di `ecosistema`,
 * percorso, page loader parametrico, link delle pagine inglesi dei lotti 1-2.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

import { CARDS, CATALOG, PROJECTS, renderStates } from "./projects-dom-parity.mjs";
import { GENERATED_MARKER, TEXT as PAGE_TEXT, escapeHtml, projectField, renderProjectPage } from "../src/import/pages/project.js";
import { TEXT as INDEX_TEXT, renderProjectsIndexPage } from "../src/import/pages/projects-index.js";
import { PROJECTS_TEXT, compact, filterProjects, withCatalogState } from "../src/import/projects.js";
import { PROJECT_DETAIL_TEXT, detailLink, projectIndicators } from "../src/import/project-detail.js";
import { projectRows } from "../src/import/project-page.js";
import { renderDatasets, renderProjects } from "../src/import/home.js";
import { ROUTE_TABLE, counterpartHref, localizedHref, publishedEnglishPaths, resolveRoute } from "../src/import/i18n/routes.js";
import { breadcrumbItems, languageSwitcher, renderShellHeader, TEMPLATE_PAGES } from "../scripts/shell.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const SITE = "https://explorer.dataciviclab.org";
const byslug = (slug) => PROJECTS.projects.find((p) => p.slug === slug);
const snapshotInstalled = existsSync(join(ROOT, "src/data/projects.json"));

/** Testo visibile fuori dagli elementi `lang="it"` (e dai marcatori nascosti). */
function englishText(html) {
  const dom = new JSDOM(`<!DOCTYPE html><body>${html}</body>`);
  const body = dom.window.document.body;
  body.querySelectorAll('[lang="it"], [aria-hidden="true"], .dcl-sr-only, script, style').forEach((n) => n.remove());
  return body.textContent.replace(/\s+/g, " ");
}

/** Testi italiani d'interfaccia (solo stringhe e risultati delle funzioni) di un dizionario. */
const italianStrings = (dict) => Object.values(dict).flatMap((v) => (typeof v === "function" ? [v("7", "8")] : Array.isArray(v) ? v.map(([, l]) => l) : [v]))
  .map((s) => String(s).replace(/<[^>]+>/g, "").trim()).filter((s) => s.length > 3 && !/^[\w./-]+$/.test(s));

describe("B3: template della pagina progetto", () => {
  it("italiano: identico alle pagine generate da build_page e installate dallo snapshot", { skip: !snapshotInstalled && "snapshot non installato" }, () => {
    const doc = JSON.parse(readFileSync(join(ROOT, "src/data/projects.json"), "utf-8"));
    const site = `https://${readFileSync(join(ROOT, "static/CNAME"), "utf-8").trim()}`;
    const diverse = doc.projects.filter((p) => renderProjectPage(p, "it", site) !== readFileSync(join(ROOT, "src/progetti", `${p.slug}.md`), "utf-8"));
    assert.deepEqual(diverse.map((p) => p.slug), []);
    assert.ok(doc.projects.length >= 40, String(doc.projects.length));
  });

  it("testi G3 completi e paralleli all'italiano; identificatori invariati", () => {
    assert.deepEqual(Object.keys(PAGE_TEXT.en).sort(), Object.keys(PAGE_TEXT.it).sort());
    for (const key of Object.keys(PAGE_TEXT.it)) {
      const [a, b] = [PAGE_TEXT.it[key], PAGE_TEXT.en[key]];
      assert.equal(typeof b, typeof a, key);
      if (["metaSlug", "metaStatus"].includes(key)) assert.equal(b, a, `${key}: identificatore`);
      else if (key === "descNote") assert.equal(b, "Description shown in its original language.");
      else if (typeof a === "function") assert.notEqual(b("x"), a("x"), key);
      else assert.notEqual(b, a, key);
    }
    assert.equal(PAGE_TEXT.en.viz, "Visualisations and data series");
    assert.equal(PAGE_TEXT.en.successor("X"), " Its work continues in X.");
  });

  it("inglese: titolo, meta e og:url inglesi, import da ../../, nessun marcatore del generatore", () => {
    const md = renderProjectPage(byslug("bilancio-aperto"), "en", SITE);
    assert.match(md, /^---\ntitle: "Open budget"\nhead: ".*og:url\\" content=\\"https:\/\/explorer\.dataciviclab\.org\/en\/projects\/bilancio-aperto\\".*"\ntoc: false\n---\n/);
    assert.match(md, /<meta name=\\"description\\" content=\\"Municipal revenue and expenditure.\\">/);
    assert.ok(md.includes('import { mountProjectDetail } from "../../import/project-detail.js";'));
    assert.ok(md.includes('FileAttachment("../../data/projects.json")'));
    assert.ok(md.includes("mountProjectDetail({ project, projects, catalog, cards, locale: \"en\" });"));
    assert.ok(!md.includes(GENERATED_MARKER));
    assert.doesNotMatch(md, /undefined|\[object |NaN/);
    assert.equal(md, renderProjectPage(byslug("bilancio-aperto"), "en", SITE), "deterministico");
  });

  it("fallback P3/P4: slug senza lang; nome e descrizione originali con lang=\"it\" e nota; traduzioni senza lang", () => {
    const slugName = renderProjectPage(byslug("costituzione-italiana"), "en", SITE);
    assert.match(slugName, /<h1 class="dcl-h1 is-wide">costituzione-italiana<\/h1>/);
    assert.match(slugName, /<p class="dcl-lead project-description" lang="it">Il testo della Costituzione «interrogabile».<\/p>\n<p class="dcl-text-xs is-muted project-description-note">Description shown in its original language.<\/p>/);
    const italian = renderProjectPage(byslug("rifiuti-locali"), "en", SITE);
    assert.match(italian, /<h1 class="dcl-h1 is-wide" lang="it">Rifiuti locali<\/h1>/);
    assert.match(italian, /^title: "Rifiuti locali"$/m);
    const translated = renderProjectPage(byslug("bilancio-aperto"), "en", SITE);
    assert.match(translated, /<h1 class="dcl-h1 is-wide">Open budget<\/h1>/);
    assert.match(translated, /<p class="dcl-lead project-description">Municipal revenue and expenditure.<\/p>\n<\/div>/);
    assert.doesNotMatch(translated, /project-description-note/);
    // Descrizione vuota: nessuna nota.
    assert.doesNotMatch(renderProjectPage(byslug("senza-dati"), "en", SITE), /project-description-note/);
    // R3: mai lang o nota sugli identificatori (slug, dominio, fonti, percorsi).
    for (const md of [slugName, italian, translated]) {
      assert.doesNotMatch(md, /<dd class="is-mono" lang=|<span class="dcl-topic-chip is-static" lang=|<span class="dcl-mono" lang=/);
    }
  });

  it("riferimento: testi G3, successore dalla tabella delle rotte, hook inglese", () => {
    const md = renderProjectPage(byslug("progetto-storico"), "en", SITE);
    assert.ok(md.includes('<div class="dcl-frame-notice-title">Historical reference project</div><p>No longer in active development. Its work continues in <a href="/en/projects/rifiuti-locali">rifiuti-locali</a>.</p>'));
    assert.ok(md.includes("<span>Historical reference</span>"));
    assert.match(md, /<p class="dcl-lead project-hook"><strong>The first proof of work.<\/strong><\/p>/);
    assert.ok(md.includes("<dt>domain</dt><dd class=\"is-mono\">—</dd>"));
  });

  it("sito esterno e metadati: testi G3, nessuna stringa italiana fuori da lang=\"it\"", () => {
    const md = renderProjectPage(byslug("rifiuti-locali"), "en", SITE);
    assert.ok(md.includes('<div class="dcl-aside-title">External website or dashboard</div>'));
    assert.ok(md.includes("<span>Visit the project website</span>"));
    for (const p of PROJECTS.projects) {
      const body = renderProjectPage(p, "en", SITE).split("\n---\n")[1].split("```js")[0];
      const text = englishText(body);
      for (const s of italianStrings(PAGE_TEXT.it)) assert.ok(!text.includes(s), `${p.slug}: «${s}»`);
    }
  });

  it("escapeHtml come html.escape di Python (apostrofo &#x27;)", () => {
    assert.equal(escapeHtml(`a & <b> "c" 'd'`), "a &amp; &lt;b&gt; &quot;c&quot; &#x27;d&#x27;");
  });

  it("projectField: italiano invariato; inglese tradotto o marcato, slug mai marcato", () => {
    assert.deepEqual(projectField(byslug("rifiuti-locali"), "name", "it"), { value: "Rifiuti locali", lang: "" });
    assert.deepEqual(projectField(byslug("rifiuti-locali"), "name", "en"), { value: "Rifiuti locali", lang: "it" });
    assert.deepEqual(projectField(byslug("bilancio-aperto"), "name", "en"), { value: "Open budget", lang: "" });
    assert.deepEqual(projectField(byslug("costituzione-italiana"), "name", "en"), { value: "costituzione-italiana", lang: "" });
    assert.deepEqual(projectField(byslug("senza-dati"), "description", "en"), { value: "", lang: "" });
  });
});

describe("B3: page loader parametrico /en/projects/:slug (spike S1)", () => {
  const loader = join(ROOT, "src/en/projects/[slug].md.js");

  it("riceve lo slug da Framework (--slug) e stampa il template inglese", { skip: !snapshotInstalled && "snapshot non installato" }, () => {
    const out = execFileSync(process.execPath, [loader, "--slug=progetto-pilota"], { encoding: "utf-8" });
    const doc = JSON.parse(readFileSync(join(ROOT, "src/data/projects.json"), "utf-8"));
    const site = `https://${readFileSync(join(ROOT, "static/CNAME"), "utf-8").trim()}`;
    assert.equal(out, renderProjectPage(doc.projects.find((p) => p.slug === "progetto-pilota"), "en", site));
  });

  it("slug sconosciuto o dati assenti: errore esplicito, nessuna pagina vuota (C3)", () => {
    const run = spawnSync(process.execPath, [loader, "--slug=__inesistente__"], { encoding: "utf-8" });
    assert.notEqual(run.status, 0);
    assert.equal(run.stdout, "");
    assert.match(run.stderr, /\/en\/projects\/__inesistente__: (progetto assente da src\/data\/projects\.json|src\/data\/projects\.json assente)/);
  });

  it("loader senza markup proprio, accanto all'indice; nessun .md statico in src/en/projects", () => {
    const code = readFileSync(loader, "utf-8");
    assert.match(code, /emit\(renderProjectPage\(project, "en", /);
    assert.ok(!code.includes("<div"));
    assert.deepEqual(readdirSync(join(ROOT, "src/en/projects")).sort(), ["[slug].md.js", "index.md.js"]);
    assert.match(readFileSync(join(ROOT, "src/en/projects/index.md.js"), "utf-8"), /emit\(renderProjectsIndexPage\("en"\)\);/);
  });
});

describe("B3: indice dei progetti", () => {
  it("template: testi approvati, mountProjects con la lingua, nota di sezione solo in inglese", () => {
    const en = renderProjectsIndexPage("en");
    assert.ok(en.includes("mountProjects({projects, catalog, locale: \"en\"});"));
    assert.ok(en.includes('<p class="dcl-source-note">Project names and descriptions are shown in their original language unless an English translation is available.</p>'));
    assert.ok(renderProjectsIndexPage("it").includes("mountProjects({projects, catalog});"));
    assert.ok(!renderProjectsIndexPage("it").includes("dcl-source-note"));
    assert.equal(INDEX_TEXT.it.fallbackNote, "");
  });

  it("testi dinamici G3 (§1) paralleli all'italiano; numeri compatti P7", () => {
    assert.deepEqual(Object.keys(PROJECTS_TEXT.en).sort(), Object.keys(PROJECTS_TEXT.it).sort());
    assert.equal(PROJECTS_TEXT.en.emptyText, "Try broadening your search or resetting the filters to see all the sheets in the catalogue.");
    assert.equal(PROJECTS_TEXT.en.emptyTitle, "No project sheets match the selected filters");
    assert.equal(PROJECTS_TEXT.en.chip, "Project sheet");
    assert.deepEqual([compact(1834567, "en"), compact(2345678901, "en"), compact(54321, "en")], ["1.8m", "2.3bn", "54,321"]);
    assert.deepEqual([compact(1834567), compact(2345678901), compact(54321)], ["1,8 mln", "2,3 mld", "54.321"]);
  });

  it("ricerca: in inglese anche sui campi *_en, in italiano invariata", () => {
    const list = withCatalogState(PROJECTS.projects, CATALOG);
    assert.deepEqual(filterProjects(list, { query: "budget", locale: "en" }).map((p) => p.slug), ["bilancio-aperto"]);
    assert.deepEqual(filterProjects(list, { query: "budget" }).map((p) => p.slug), []);
    assert.deepEqual(filterProjects(list, { query: "bilancio", locale: "en" }).map((p) => p.slug), ["bilancio-aperto"]);
  });

  it("DOM inglese: link /en/projects/, testi inglesi, originali marcati, slug e temi senza lang", async () => {
    const states = await renderStates(ROOT, "en");
    const html = states["indice:caricamento"];
    assert.ok(html.includes('<a href="/en/projects/bilancio-aperto">Open budget</a>'));
    assert.ok(html.includes('<a href="/en/projects/costituzione-italiana">costituzione-italiana</a>'));
    assert.ok(html.includes('<a href="/en/projects/rifiuti-locali"><span lang="it">Rifiuti locali</span></a>'));
    assert.ok(html.includes('<p class="dcl-card-desc is-plain"><span lang="it">Raccolta differenziata per comune.</span></p>'));
    assert.ok(html.includes('<p class="dcl-card-desc is-plain">The first proof of work.</p>'));
    assert.ok(html.includes("<dt>Clean rows</dt><dd title=\"2.3bn\">2.3bn</dd>"));
    assert.ok(html.includes('data-status="reference" aria-pressed="false">Historical reference (1)</button>'));
    assert.doesNotMatch(html, /href="\/progetti\//);
    assert.doesNotMatch(html, /class="dcl-topic-chip[^"]*"[^>]*lang=|data-topic-filter="[^"]+"[^>]*lang=/);
    for (const [name, state] of Object.entries(states).filter(([k]) => k.startsWith("indice:"))) {
      const text = englishText(state);
      for (const s of italianStrings(PROJECTS_TEXT.it).concat(italianStrings(INDEX_TEXT.it))) assert.ok(!text.includes(s), `${name}: «${s}»`);
    }
    assert.match(states["indice:ricerca-vuota"], /No project sheets match the selected filters<\/div><p>Try broadening your search or resetting the filters/);
  });

  it("DOM italiano: identico al riferimento di main in tutti gli stati (B1-FU2 esteso)", async () => {
    const expected = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/projects-dom-parity-it.json"), "utf-8"));
    const actual = await renderStates(ROOT, "it");
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
    for (const key of Object.keys(expected)) assert.equal(actual[key], expected[key], key);
  });
});

describe("B3: corpo dinamico della scheda progetto", () => {
  it("testi G3 (§3) paralleli all'italiano; R1, R4, R5", () => {
    assert.deepEqual(Object.keys(PROJECT_DETAIL_TEXT.en).sort(), Object.keys(PROJECT_DETAIL_TEXT.it).sort());
    const T = PROJECT_DETAIL_TEXT.en;
    assert.ok(T.vizEmptyText.endsWith("once the project's datasets have a page in Data Explorer."));
    assert.equal(T.dsNote, "Dataset names, themes, and descriptions are shown in their original language unless an English translation is available.");
    assert.deepEqual([T.dsRows(1), T.dsRows(0), T.dsRows(2), T.dsRows(12345)], ["1 row", "0 rows", "2 rows", "12,345 rows"]);
    assert.deepEqual([PROJECT_DETAIL_TEXT.it.dsRows(1), PROJECT_DETAIL_TEXT.it.dsRows(12345)], ["1 righe", "12.345 righe"], "italiano invariato");
    assert.deepEqual(projectIndicators(byslug("bilancio-aperto"), [{ published: true }], "en").map(([k]) => k),
      ["Datasets in the registry", "Published in Data Explorer", "Clean rows", "Declared period", "Sources", "Linked analyses"]);
  });

  it("link: schede → /en/data-cards, dashboard e pagine fuori tabella in italiano con hreflang e « · IT»", () => {
    assert.deepEqual(detailLink("/schede/x", "en"), { href: "/en/data-cards/x", attrs: 'href="/en/data-cards/x"', marker: "" });
    const dash = detailLink("/dataset/x", "en");
    assert.equal(dash.attrs, 'href="/dataset/x" hreflang="it"');
    assert.match(dash.marker, /· IT<\/span><span class="dcl-sr-only"> \(in Italian\)/);
    assert.equal(detailLink("/cross-views/x", "en").attrs, 'href="/cross-views/x" hreflang="it"');
    assert.deepEqual(detailLink("/dataset/x"), { href: "/dataset/x", attrs: 'href="/dataset/x"', marker: "" });
  });

  it("righe dei dataset: name_en della scheda, altrimenti originale marcato salvo lo slug; ordine per lingua", () => {
    const rows = projectRows({ project: byslug("bilancio-aperto"), catalog: CATALOG, cards: CARDS, locale: "en" });
    assert.deepEqual(rows.map((r) => [r.name, r.name_lang]), [["Entrate comunali", "it"], ["Municipal spending", ""], ["bil_scheda", ""]]);
    const it = projectRows({ project: byslug("bilancio-aperto"), catalog: CATALOG, cards: CARDS });
    assert.ok(it.every((r) => !("name_lang" in r)), "italiano invariato");
    assert.deepEqual(it.map((r) => r.name), ["Entrate comunali", "Spese dei comuni", "bil_scheda"]);
  });

  it("DOM inglese: prefissi fuori da lang=\"it\", identificatori senza lang, nota ds.note, 0 stringhe italiane", async () => {
    const states = await renderStates(ROOT, "en");
    const html = states["scheda:bilancio-aperto"];
    assert.ok(html.includes('<span id="dcl-proj-datasets-count">3 linked · 2 published</span>'));
    assert.ok(html.includes('<a class="dcl-row-card" href="/en/data-cards/bil-spese">'));
    assert.ok(html.includes('<a class="dcl-row-card" href="/dataset/bil-entrate" hreflang="it">'));
    assert.ok(html.includes("<span>Open dataset <span class=\"dcl-pending-label\" aria-hidden=\"true\">· IT</span>"));
    assert.ok(html.includes('<span lang="it">Entrate contro uscite</span>'));
    assert.ok(html.includes("<span>analisi-senza-pagina</span>"), "nome = slug: identificatore");
    assert.ok(html.includes("<span>1 row</span>") && html.includes("<span>0 rows</span>"));
    assert.ok(html.includes('<p class="dcl-source-note">Dataset names, themes, and descriptions are shown in their original language unless an English translation is available.</p>'));
    assert.ok(html.includes('href="/en/projects/rifiuti-locali"><div class="dcl-rel-proj-title"><span lang="it">Rifiuti locali</span></div>'));
    // FU-381-L2: nessun prefisso o etichetta inglese dentro uno span lang="it".
    const dom = new JSDOM(`<body>${Object.values(states).join("")}</body>`);
    for (const el of dom.window.document.querySelectorAll('[lang="it"]')) {
      assert.ok(!el.querySelector(".dcl-pending-label, .dcl-sr-only, .dcl-license-pending, .dcl-nopage"), el.outerHTML);
    }
    // FU-381-L3: mai lang su slug, domini, fonti, percorsi.
    assert.doesNotMatch(Object.values(states).join(""), /class="dcl-(topic-chip|mono-11|row-meta)[^"]*" lang=|<span lang="it">[a-z0-9_-]+<\/span>/);
    const reference = states["scheda:progetto-storico"];
    assert.ok(reference.includes("Historical reference project</div><p>No data published for this project"));
    for (const [name, state] of Object.entries(states).filter(([k]) => k.startsWith("scheda:"))) {
      const text = englishText(state);
      for (const s of italianStrings(PROJECT_DETAIL_TEXT.it)) assert.ok(!text.includes(s), `${name}: «${s}»`);
    }
    // Nota solo se almeno una riga resta in lingua originale.
    assert.match(states["scheda:costituzione-italiana"], /<span lang="it">Articoli<\/span>[\s\S]*dcl-source-note/);
    assert.doesNotMatch(states["scheda:senza-dati"], /dcl-source-note/);
  });
});

describe("B3: rotte, selettore, percorso, navigazione", () => {
  it("progetti tradotti; /progetti/ecosistema esplicita prima di project-detail (C2)", () => {
    const ids = ROUTE_TABLE.map((r) => r.id);
    assert.ok(ids.indexOf("project-ecosystem") < ids.indexOf("project-detail"));
    assert.deepEqual(ROUTE_TABLE.find((r) => r.id === "project-ecosystem"), { id: "project-ecosystem", it: "/progetti/ecosistema", en: null, translated: false });
    assert.equal(resolveRoute("/progetti/ecosistema").route.id, "project-ecosystem");
    assert.equal(counterpartHref("/progetti/ecosistema", "en"), null);
    assert.match(languageSwitcher("/progetti/ecosistema"), /class="dcl-lang-btn is-pending" lang="en"/);
    assert.ok(publishedEnglishPaths().includes("/en/projects/"));
    assert.ok(!publishedEnglishPaths().some((p) => p.includes(":")));
  });

  it("selettore nei due sensi su indice e schede", () => {
    assert.equal(counterpartHref("/progetti/", "en"), "/en/projects/");
    assert.equal(counterpartHref("/progetti/index", "en"), "/en/projects/");
    assert.equal(counterpartHref("/en/projects/", "it"), "/progetti/");
    assert.equal(counterpartHref("/progetti/rifiuti-urbani", "en"), "/en/projects/rifiuti-urbani");
    assert.equal(counterpartHref("/en/projects/rifiuti-urbani", "it"), "/progetti/rifiuti-urbani");
    assert.match(languageSwitcher("/progetti/eurostat"), /<a class="dcl-lang-btn" href="\/en\/projects\/eurostat" hreflang="en" lang="en" title="English" data-dcl-lang="en">en<\/a>/);
    assert.match(languageSwitcher("/en/projects/eurostat"), /<a class="dcl-lang-btn" href="\/progetti\/eurostat" hreflang="it" lang="it" title="Italiano" data-dcl-lang="it">it<\/a>/);
  });

  it("percorso P8: Home › Projects › <progetto>; italiano invariato", () => {
    assert.deepEqual(breadcrumbItems("/en/projects/eurostat", "eurostat"), [["Home", "/en/"], ["Projects", "/en/projects/"], ["eurostat", null]]);
    assert.deepEqual(breadcrumbItems("/en/projects/index", "Projects"), [["Home", "/en/"], ["Projects", null]]);
    assert.deepEqual(breadcrumbItems("/progetti/eurostat", "eurostat"), [["Home", "/"], ["Progetti", "/progetti/"], ["eurostat", null]]);
  });

  it("voce Projects attiva sull'indice e sulle schede inglesi; indice tra le pagine trasposte", () => {
    for (const path of ["/en/projects/", "/en/projects/eurostat"]) {
      assert.match(renderShellHeader({ path, title: "x" }), /<a class="dcl-nav-link" href="\/en\/projects\/" aria-current="page">Projects<\/a>/, path);
    }
    assert.ok(TEMPLATE_PAGES.includes("/en/projects/"));
    assert.ok(!TEMPLATE_PAGES.some((p) => p.startsWith("/en/projects/") && p !== "/en/projects/"), "le schede, come in italiano, non sono pagine trasposte");
  });

  it("generate-config: /en/projects/<slug> solo per i progetti di projects.json, senza pagine sorgente", () => {
    const code = readFileSync(join(ROOT, "scripts/generate-config.mjs"), "utf-8");
    assert.match(code, /routeById\("project-detail"\)\?\.translated/);
    assert.match(code, /\["index", "ecosistema"\]\.includes\(slug\)/);
  });
});

describe("B3: link verso i progetti dalle pagine inglesi dei lotti 1-2 (P5)", () => {
  const EN_PAGES = ["src/en/index.md", "src/en/collaborations.md", "src/en/methodology/index.md"];

  it("nessun link a /progetti/ dalle pagine inglesi; href = tabella delle rotte, senza « · IT»", () => {
    for (const file of EN_PAGES) {
      const md = readFileSync(join(ROOT, file), "utf-8");
      assert.doesNotMatch(md, /href="\/progetti\//, file);
      for (const [tag, href, body] of md.matchAll(/<a [^>]*href="(\/en\/projects\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
        const slug = href.replace("/en/projects/", "");
        assert.equal(href, slug ? localizedHref("project-detail", "en", { slug }).href : localizedHref("projects", "en").href, tag);
        assert.doesNotMatch(tag, /hreflang=/, tag);
        assert.doesNotMatch(body, /dcl-pending-label|dcl-sr-only/, tag);
      }
    }
    assert.match(readFileSync(join(ROOT, "src/en/methodology/index.md"), "utf-8"), /href="\/en\/projects\/progetto-pilota">progetto-pilota<\/a>[\s\S]*href="\/en\/projects\/rifiuti-urbani">rifiuti-urbani<\/a>/);
  });

  it("homepage inglese: schede verso /en/projects/<slug> senza « · IT»; italiano invariato", () => {
    const dom = new JSDOM("<!DOCTYPE html><body><div id=\"t\"></div></body>");
    const prev = globalThis.document;
    globalThis.document = dom.window.document;
    try {
      const target = dom.window.document.getElementById("t");
      renderProjects(target, PROJECTS, "en");
      const html = target.innerHTML;
      assert.match(html, /<a class="dcl-card dcl-project" href="\/en\/projects\/bilancio-aperto">/);
      assert.doesNotMatch(html, /hreflang=|dcl-pending-label/);
      renderProjects(target, PROJECTS, "it");
      assert.match(target.innerHTML, /<a class="dcl-card dcl-project" href="\/progetti\/bilancio-aperto">/);
    } finally {
      globalThis.document = prev;
    }
  });
});

describe("B3: override dichiarativo di eurostat (P6)", () => {
  const yml = readFileSync(join(ROOT, "catalog/projects/eurostat.yml"), "utf-8");
  const field = (key) => JSON.parse(yml.match(new RegExp(`^${key}: (".*")$`, "m"))[1]);

  it("description e description_en uguali, nessun altro campo editoriale", () => {
    assert.equal(field("description"), field("description_en"));
    assert.deepEqual(yml.split("\n").filter((l) => /^[a-z_]+:/.test(l)).map((l) => l.split(":")[0]), ["repo", "description", "description_en"]);
  });

  it("description identica, byte per byte, al testo pubblicato nello snapshot", { skip: !snapshotInstalled && "snapshot non installato" }, () => {
    const doc = JSON.parse(readFileSync(join(ROOT, "src/data/projects.json"), "utf-8"));
    const published = doc.projects.find((p) => p.slug === "eurostat");
    assert.ok(published, "eurostat nello snapshot");
    assert.equal(Buffer.compare(Buffer.from(field("description")), Buffer.from(published.description)), 0);
  });
});

// ── Review di Gabri su DE#382 (finding Medium): homepage inglese ────────────
// I blocchi dati della homepage usano `name_en`/`description_en` (progetti) e
// i campi `*_en` del catalogo (dataset), con `lang="it"` solo sui campi rimasti
// in lingua originale; le schede `/schede/x` vanno a `/en/data-cards/x`.
describe("DE#382: homepage inglese con i campi *_en", () => {
  const HOME = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/home-data.json"), "utf-8"));
  const PARITY = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/home-dom-parity-it.json"), "utf-8"));
  const render = (projectsDoc, catalog, locale) => {
    const dom = new JSDOM('<!DOCTYPE html><body><div id="p"></div><div id="d"></div></body>');
    const prev = globalThis.document;
    globalThis.document = dom.window.document;
    try {
      renderProjects(dom.window.document.getElementById("p"), projectsDoc, locale);
      renderDatasets(dom.window.document.getElementById("d"), catalog, locale);
    } finally {
      globalThis.document = prev;
    }
    return dom.window.document;
  };
  const projectCards = (doc) => [...doc.querySelectorAll("#p a.dcl-project")].map((a) => ({
    href: a.getAttribute("href"),
    hreflang: a.getAttribute("hreflang"),
    title: a.querySelector("h3"),
    desc: a.querySelector(".dcl-card-desc"),
    tags: a.querySelector(".dcl-card-tags"),
  }));
  const datasetCards = (doc) => [...doc.querySelectorAll("#d .dcl-dataset")].map((c) => ({
    theme: c.querySelector(".dcl-accent-text"),
    title: c.querySelector("h3"),
    link: c.querySelector("h3 a"),
    desc: c.querySelector(".dcl-card-desc"),
  }));
  // Testo visibile del titolo, senza il marcatore « · IT» per i lettori di schermo.
  const visible = (el) => [...el.querySelectorAll(".dcl-sr-only, .dcl-pending-label")].reduce((t, n) => t.replace(n.textContent, ""), el.textContent).trim();

  it("italiano identico al codice di 61ff692 (riferimento generato)", () => {
    const doc = render(HOME.projects, HOME.catalog, "it");
    assert.equal(doc.getElementById("p").innerHTML, PARITY.projects);
    assert.equal(doc.getElementById("d").innerHTML, PARITY.datasets);
  });

  it("progetti: *_en se c'è, altrimenti italiano marcato; slug e temi mai marcati", () => {
    const [tradotto, soloNome, slug] = projectCards(render(HOME.projects, HOME.catalog, "en"));
    assert.equal(tradotto.title.textContent, "Translated accounts");
    assert.equal(tradotto.title.getAttribute("lang"), null);
    assert.equal(tradotto.desc.textContent, "Translated description.");
    assert.equal(tradotto.desc.getAttribute("lang"), null);
    assert.equal(tradotto.href, "/en/projects/conti-tradotti");
    assert.equal(tradotto.hreflang, null);
    assert.equal(soloNome.title.textContent, "Only the name translated");
    assert.equal(soloNome.title.getAttribute("lang"), null);
    assert.equal(soloNome.desc.textContent, "Descrizione solo italiana.");
    assert.equal(soloNome.desc.getAttribute("lang"), "it");
    assert.equal(slug.title.textContent, "open-slug");
    assert.equal(slug.title.getAttribute("lang"), null, "nome uguale allo slug: identificatore (P3)");
    assert.equal(slug.desc.getAttribute("lang"), "it");
    for (const card of [tradotto, soloNome, slug]) assert.equal(card.tags.getAttribute("lang"), null);
  });

  it("dataset: *_en del catalogo; scheda /schede/x verso /en/data-cards/x senza « · IT»", () => {
    const [tradotto, italiano, scheda] = datasetCards(render(HOME.projects, HOME.catalog, "en"));
    assert.equal(visible(tradotto.title), "Translated dataset");
    assert.equal(tradotto.title.getAttribute("lang"), null);
    assert.equal(tradotto.theme.textContent, "Public finance");
    assert.equal(tradotto.desc.textContent, "Dataset description.");
    // Pagina dataset solo italiana: hreflang e « · IT» restano.
    assert.equal(tradotto.link.getAttribute("href"), "/dataset/ds-tradotto");
    assert.equal(tradotto.link.getAttribute("hreflang"), "it");
    assert.ok(tradotto.link.querySelector(".dcl-pending-label"));
    assert.equal(visible(italiano.title), "Dataset italiano");
    assert.equal(italiano.title.getAttribute("lang"), "it");
    assert.equal(italiano.theme.getAttribute("lang"), "it");
    assert.equal(italiano.desc.getAttribute("lang"), "it");
    assert.equal(scheda.link.getAttribute("href"), "/en/data-cards/ds-scheda");
    assert.equal(scheda.link.getAttribute("hreflang"), null);
    assert.equal(scheda.link.querySelector(".dcl-pending-label, .dcl-sr-only"), null);
    assert.equal(scheda.link.textContent, "Eurostat sheet");
  });

  it("note di sezione: fallback condizionale (testi G3 dell'indice e del catalogo)", () => {
    const md = readFileSync(join(ROOT, "src/en/index.md"), "utf-8");
    assert.match(md, /project names and descriptions are shown in their original language unless an English translation is available\./);
    assert.match(md, /Dataset names, themes, and descriptions are shown in their original language unless an English translation is available\./);
    assert.doesNotMatch(md, /shown in Italian, their original language/);
  });

  it("snapshot reale: testo delle schede in inglese dove la traduzione esiste", { skip: !snapshotInstalled && "snapshot non installato" }, () => {
    const projectsDoc = JSON.parse(readFileSync(join(ROOT, "src/data/projects.json"), "utf-8"));
    const catalog = JSON.parse(readFileSync(join(ROOT, "src/data/catalog.json"), "utf-8"));
    const doc = render(projectsDoc, catalog, "en");
    const cards = projectCards(doc);
    assert.equal(cards.length, 6);
    for (const card of cards) {
      const p = projectsDoc.projects.find((x) => `/en/projects/${x.slug}` === card.href);
      assert.ok(p, card.href);
      assert.equal(card.title.textContent, p.name_en || p.name, card.href);
      assert.equal(card.title.getAttribute("lang"), p.name_en || p.name === p.slug ? null : "it", card.href);
      assert.equal(card.desc.textContent, p.description_en || p.description, card.href);
      assert.equal(card.desc.getAttribute("lang"), p.description_en ? null : "it", card.href);
    }
    // Casi citati nella review: la card porta lo stesso titolo dell'H1 inglese.
    const bilancio = cards.find((c) => c.href === "/en/projects/bilancio-pubblico");
    if (bilancio) assert.equal(bilancio.title.textContent, "Italy's public accounts");
    for (const d of datasetCards(doc)) {
      const ds = catalog.datasets.find((x) => x.page_url === d.link.getAttribute("href") || `/en/data-cards/${x.url_slug}` === d.link.getAttribute("href"));
      assert.ok(ds, d.link.getAttribute("href"));
      assert.equal(visible(d.title), ds.name_en || ds.name);
      assert.equal(d.title.getAttribute("lang"), ds.name_en ? null : "it");
      assert.equal(d.theme.textContent, ds.theme_name_en || ds.theme_name);
    }
    const anac = datasetCards(doc).find((d) => d.link.getAttribute("href") === "/dataset/anac-bandi-gara");
    if (anac) assert.equal(visible(anac.title), "ANAC public tenders");
  });
});
