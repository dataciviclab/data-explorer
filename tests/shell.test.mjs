// Test della shell unica e della homepage (U-03): markup e funzioni pure, nessun build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  DEFAULT_THEME,
  MAIN_ANCHOR,
  ROUTES,
  SHELL_PATHS,
  breadcrumbItems,
  THEME_SCRIPT,
  escapeHtml,
  frameworkDefaultFooter,
  isShellPath,
  normalizeShellPath,
  renderShellFooter,
  renderShellHeader,
  routeLink,
  snapshotFooterLine,
} from "../scripts/shell.mjs";
import { homeDatasets, homeKpis, projectItaly, renderKpis, selectHomeProjects } from "../src/import/home.js";
import { buildSearchIndex, flattenPages, searchIndex } from "../scripts/search-index.mjs";
import { card, datasetHref, filterCatalog, themeBreakdown, themeSummary } from "../src/import/explorer.js";
import { renderThemePage } from "../src/import/pages/theme.js";
import { filterProjects, withCatalogState } from "../src/import/projects.js";
import { buildFrames, readFrontMatter } from "../scripts/frames.mjs";
import { frameTitle, renderFrameAside, renderFrameBand } from "../scripts/shell.mjs";

const header = renderShellHeader({ path: "/" });
const footer = renderShellFooter({ path: "/", updatedAt: "2026-12-01" });
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf-8");

describe("path della shell", () => {
  it("la homepage vale sia '/' sia '/index'", () => {
    assert.equal(normalizeShellPath("/index"), "/");
    assert.equal(normalizeShellPath("/metodo/index"), "/metodo/");
  });
  it("R-07: verificata sulla homepage, ora estesa a tutte le pagine", () => {
    assert.equal(SHELL_PATHS, null);
    assert.ok(isShellPath("/index"));
    assert.ok(isShellPath("/dataset/rifiuti-urbani"));
  });
  it("breadcrumb: nessuno in homepage, percorso del prototipo altrove", () => {
    assert.deepEqual(breadcrumbItems("/index", "x"), []);
    assert.deepEqual(breadcrumbItems("/dataset/rifiuti-urbani", "Rifiuti"), [["Home", "/"], ["Esplora", "/esplora"], ["Catalogo dataset", "/catalogo"], ["Rifiuti", null]]);
    assert.deepEqual(breadcrumbItems("/catalogo", "Catalogo dataset"), [["Home", "/"], ["Esplora", "/esplora"], ["Catalogo dataset", null]]);
    assert.deepEqual(breadcrumbItems("/progetti/index", "Progetti"), [["Home", "/"], ["Progetti", null]]);
  });
  it("pagine non ancora trasposte: skip link e ancora li crea lo script (nessun link rotto)", () => {
    const legacy = renderShellHeader({ path: "/dataset/x", title: "X" });
    assert.ok(!legacy.includes('class="dcl-skip"'));
    assert.match(legacy, /aria-label="Percorso di navigazione"/);
  });
});

describe("header (PublicShell del prototipo)", () => {
  it("lo skip link è il primo elemento e punta al contenuto della pagina", () => {
    const first = header.match(/<(a|button)\b[^>]*>/)[0];
    assert.match(first, new RegExp(`class="dcl-skip" href="#${MAIN_ANCHOR}"`));
    assert.ok(read("../src/index.md").includes(`id="${MAIN_ANCHOR}"`), "l'ancora esiste nella homepage");
  });
  it("barra di servizio prima della barra principale, con ricerca, lingua, tema, Lab Ops e GitHub", () => {
    const u = header.indexOf('class="dcl-utility"');
    assert.ok(u >= 0 && u < header.indexOf('class="dcl-mainbar"'));
    for (const s of ['data-dcl-search-toggle', 'aria-label="Lingua"', 'aria-label="Selettore tema"', "Lab Ops", 'aria-label="DataCivicLab su GitHub"']) {
      assert.ok(header.includes(s), s);
    }
  });
  it("navigazione nell'ordine del prototipo, con menu Il Lab e CTA", () => {
    const nav = header.slice(header.indexOf('aria-label="Navigazione principale"'));
    const order = ["Esplora", "Osservatori", "Progetti", "Metodo", "Collaborazioni", "Il Lab"].map((l) => nav.indexOf(`>${l}<`));
    assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), String(order));
    assert.match(header, /class="dcl-cta" href="\/contatti">Proponi una domanda</);
  });
  it("Lab Ops ed EN sono predisposti ma non sono link rotti", () => {
    // Stato per voce: pianificata «in arrivo», decisione aperta «non disponibile» (R-06, Gabri 22/12/2026).
    for (const [id, state, title] of [
      ["labOps", "non disponibile", "Strumenti tecnici del laboratorio"],
    ]) {
      assert.equal(ROUTES[id].href, null);
      assert.match(routeLink(id, "/", "x"), new RegExp(`^<span class="x is-pending" title="${title}"><span><span class="dcl-pending-name">[^<]+</span> <span class="dcl-pending-label">· ${state}</span></span></span>$`));
    }
    // U-05: pagina nel perimetro bilingue ma non ancora tradotta, EN «in arrivo» (lotto 4: guida non tradotta).
    assert.match(renderShellHeader({ path: "/metodo/documentazione/guida-di-prova", title: "Guida di prova" }), /lang="en" title="English version of this page"><span>en<span class="dcl-pending-label" lang="it"> · in arrivo<\/span>/);
    // Fuori dal perimetro bilingue (D-G): dashboard, viste incrociate, segnaposto /progetti/ecosistema.
    for (const path of ["/dataset/rifiuti-urbani", "/cross-views/entrate-vs-spese"]) {
      assert.match(renderShellHeader({ path, title: "X" }), /title="English version not available for this page"><span>en<span class="dcl-pending-label" lang="it"> · non disponibile<\/span>/);
    }
    assert.match(renderShellHeader({ path: "/progetti/ecosistema", title: "Ecosistema" }), /lang="en" title="English version not available for this page"><span>en<span class="dcl-pending-label" lang="it"> · non disponibile<\/span>/);
  });
  it("R-06: voci in arrivo con etichetta testuale, senza aria-disabled e senza focus", () => {
    const html = header + renderShellFooter({ path: "/" });
    assert.doesNotMatch(html, /aria-disabled/);
    const pending = html.match(/<span class="[^"]*is-pending[^"]*"[^>]*>/g) ?? [];
    assert.ok(pending.length >= 3, String(pending.length));
    for (const tag of pending) assert.doesNotMatch(tag, /tabindex|role=/);
    // Osservatori e Visualizzazioni hanno la loro pagina: link, senza etichetta di attesa.
    assert.match(html, /href="\/osservatori"/);
    assert.match(html, /href="\/visualizzazioni"/);
    assert.doesNotMatch(html, /· in arrivo/);
  });
  it("menu mobile e pannello di ricerca chiusi di default, con aria-controls", () => {
    assert.match(header, /aria-controls="dcl-mobile-nav"/);
    assert.match(header, /<nav class="dcl-mobile-nav" id="dcl-mobile-nav" aria-label="Navigazione mobile" hidden>/);
    assert.match(header, /<div class="dcl-search-panel" id="dcl-search-panel" hidden>/);
  });
  it("Griglia Civica B: 7 rettangoli in currentColor", () => {
    const mark = header.match(/<svg class="dcl-mark"[\s\S]*?<\/svg>/)[0];
    assert.equal((mark.match(/<rect /g) || []).length, 7);
    assert.ok(!/fill="#/.test(mark));
    // D-C: marchio interamente monocromatico, nessun modulo d'accento.
    assert.equal((mark.match(/<rect [^>]*fill="currentColor"/g) || []).length, 7);
    assert.doesNotMatch(mark, /--dcl-accent/);
  });
  it("R-06: tooltip chiudibili con Escape e raggiungibili dal puntatore (WCAG 1.4.13)", async () => {
    const { SHELL_SCRIPT } = await import("../scripts/shell.mjs");
    assert.match(SHELL_SCRIPT, /e\.key!=="Escape"\)return;var t=qa\(":is\(button,a\):is\(:hover,:focus-visible\):not\(\[data-tip-off\]\) > \.dcl-tooltip"\);if\(!t\.length\)return;[^\n]*e\.stopImmediatePropagation\(\);\},true\)/);
    assert.match(SHELL_SCRIPT, /closest\("\.dcl-tooltip"\)\)\{e\.preventDefault\(\);e\.stopPropagation\(\);\}\},true\)/);
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    const tip = css.match(/\n\.dcl-tooltip \{[^}]*\}/)[0];
    assert.doesNotMatch(tip, /pointer-events: none/);
    assert.match(tip, /visibility 0s linear 150ms/);
    assert.match(css, /:is\(button, a\)\[data-tip-off\] > \.dcl-tooltip \{[^}]*visibility: hidden/);
  });
  it("R-06: target di almeno 44 px sotto i 1024 px", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    const block = css.slice(css.indexOf("R-06: target ≥ 44×44 px"));
    assert.match(block, /\.dcl-theme-touch \.dcl-theme-btn \{\s*width: 2\.75rem;\s*height: 2\.75rem;/);
    assert.match(block, /min-width: 44px;\s*min-height: 44px;\s*transform: translate\(-50%, -50%\);/);
    for (const sel of [".dcl-utility-inner {", ".dcl-theme-compact::before", ".dcl-theme-compact .dcl-theme-btn {", ".dcl-bc-link {", ".dcl-section-links a.dcl-link", ".dcl-toc a", ".dcl-search-close"]) {
      assert.ok(block.includes(sel), sel);
    }
  });
  it("R-06: schede dataset, target del titolo di 44 px senza coprire descrizione e badge licenza", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    // Regressione (review su 21583c4): nessuna area estesa del link sull'intera scheda.
    assert.doesNotMatch(css, /\.dcl-card-title a::(after|before)/);
    assert.doesNotMatch(css, /\.dcl-dataset \{\s*position: relative;/);
    assert.match(css, /\.dcl-page \.dcl-dataset \.dcl-card-title a \{\s*display: inline-flex;\s*align-items: center;\s*min-width: 44px;\s*min-height: 44px;\s*\}/);
  });  it("D-C: simbolo e wordmark in nero o bianco puro, bianco sul footer scuro", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    assert.match(css, /\.dcl-lockup \.dcl-mark \{[^}]*color: var\(--dcl-logo-color/);
    assert.match(css, /\.dcl-lockup \.dcl-wordmark \{\s*color: var\(--dcl-logo-color/);
    assert.match(css, /\.dcl-footer \.dcl-lockup \.dcl-mark,\s*\.dcl-footer \.dcl-lockup \.dcl-wordmark \{\s*color: var\(--dcl-band-ink-fg/);
    assert.match(css, /:root\[data-theme="dark"\] \.dcl-footer \.dcl-lockup \.dcl-wordmark \{\s*color: var\(--dcl-logo-color/);
    assert.match(css, /:root:not\(\[data-theme\]\) \.dcl-footer \.dcl-lockup \.dcl-wordmark \{\s*color: var\(--dcl-logo-color/);
    const tokens = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf-8");
    assert.deepEqual(tokens.match(/--dcl-logo-color: #[0-9A-F]{6}/gi), ["--dcl-logo-color: #000000", "--dcl-logo-color: #FFFFFF", "--dcl-logo-color: #FFFFFF"]);
    assert.match(tokens, /:root,\s*\[data-theme="light"\] \{[^}]*--dcl-band-ink-fg: #FFFFFF;/);
  });
});

describe("tema", () => {
  it("primo accesso: Sistema come nel prototipo (divergenza da R-05 tracciata)", () => {
    assert.equal(DEFAULT_THEME, "system");
    assert.match(THEME_SCRIPT, /v="system"/);
  });
  it("il tema sta in testa all header: le pagine con head nel front matter non lo perdono", () => {
    assert.ok(renderShellHeader({ path: "/chi-siamo" }).startsWith(THEME_SCRIPT));
  });
  it("espone data-theme effettivo (light|dark), l'attributo dei token del prototipo", () => {
    assert.match(THEME_SCRIPT, /setAttribute\("data-theme",c==="system"\?/);
  });
});

describe("footer", () => {
  it("tre colonne del prototipo, data del catalogo, GitHub e Torna su", () => {
    for (const t of ["Piattaforma", "Partecipa e collabora", "Area tecnica e standard", "2026-12-01", "Torna su", ">GitHub<"]) {
      assert.ok(footer.includes(t), t);
    }
  });
  it("i link esterni si aprono in una nuova scheda con noopener", () => {
    for (const m of (header + footer).matchAll(/<a [^>]*href="https?:[^"]+"[^>]*>/g)) {
      assert.match(m[0], /target="_blank" rel="noopener noreferrer"/);
    }
  });
  it("D-065: nessuna firma automatica nei contenuti pubblicati", () => {
    assert.ok(!/claude|generated by|co-authored/i.test(header + footer + read("../src/index.md")));
  });
});

describe("homepage: dati reali o stato di attesa", () => {
  const catalog = {
    total: 4, published: 2, incubating: 2, updated_at: "2026-12-01T00:00:00",
    datasets: [
      { slug: "a", url_slug: "a", name: "Alfa", published: true, page_url: "/dataset/a", has_page: true, period: { start: 2000, end: 2024 }, source_id: "istat", theme_name: "Sanità", tags: ["sanita"], columns: [] },
      { slug: "b", url_slug: "b", name: "Beta rifiuti", published: true, page_url: "/dataset/b", has_page: true, period: { start: 2010, end: 2026 }, source_id: "ispra", theme_name: "Ambiente", tags: [], columns: [] },
      { slug: "c", name: "Gamma", published: false, page_url: null, period: {}, source_id: "anac" },
      { slug: "d", name: "Delta", published: false, page_url: null, period: {}, source_id: "anac" },
    ],
  };
  const projects = {
    projects: [
      { slug: "p1", name: "p1", status: "active", featured: false, n_published: 1 },
      { slug: "p2", name: "p2", status: "active", featured: true, n_published: 0 },
      { slug: "p3", name: "p3", status: "reference", featured: true, n_published: 9 },
    ],
  };
  it("progetti: prima quelli in evidenza, solo attivi, massimo 6", () => {
    assert.deepEqual(selectHomeProjects(projects.projects).map((p) => p.slug), ["p2", "p1"]);
  });
  it("dataset: solo pubblicati con pagina, i più recenti per periodo", () => {
    assert.deepEqual(homeDatasets(catalog).map((d) => d.slug), ["b", "a"]);
  });
  it("le date degli indicatori restano intere e il testo resta protetto", () => {
    const target = {};
    renderKpis(target, [{ label: "X", status: "disponibile", value: "1", population: "a <b> · letti il 2027-01-02", source: "s" }]);
    assert.match(target.innerHTML, /a &lt;b&gt; · letti il <span class="dcl-kpi-date">2027-01-02<\/span>/);
  });

  it("KPI senza dato restano non disponibili, senza numeri", () => {
    const k = homeKpis(catalog, projects, { radar: { status: "unavailable" }, registry: { status: "unavailable" }, repositories: { status: "unavailable" }, sources: [] });
    assert.equal(k.length, 5);
    assert.equal(k.filter((x) => x.pending).length, 3);
    assert.equal(k[3].value, "4");
    assert.ok(k.filter((x) => x.pending).every((x) => x.value === undefined));
  });
  it("ricerca su progetti, dataset pubblicati e pagine della navigazione, senza accenti", () => {
    const pages = [{ name: "Sanità", path: "/temi/sanita", pages: [{ name: "Alfa", path: "/dataset/a" }, { name: "Spesa", path: "/dataset/spesa" }] }];
    assert.equal(flattenPages(pages).length, 3);
    const idx = buildSearchIndex({ catalog, projects, pages });
    assert.equal(idx.filter((i) => i[0] === "datasets").length, 2);
    assert.deepEqual(searchIndex(idx, "sanità").datasets.map((d) => d[1]), ["Alfa"]);
    assert.deepEqual(searchIndex(idx, "rifiuti").datasets.map((d) => d[1]), ["Beta rifiuti"]);
    assert.equal(searchIndex(idx, "contatti").pages.length, 1);
    assert.equal(searchIndex(idx, "spesa").pages.length, 1, "le pagine della navigazione restano cercabili");
    assert.equal(idx.filter((i) => i[3] === "/dataset/a").length, 1, "nessun doppione tra dataset e pagine");
  });
  it("catalogo: filtri per tema, stato e testo come la vecchia homepage, più l'ordinamento", () => {
    const ds = catalog.datasets.map((d, i) => ({ ...d, theme: ["sanita", "ambiente", "", "sanita"][i] }));
    assert.equal(filterCatalog(ds, { theme: "sanita" }).length, 2);
    assert.equal(filterCatalog(ds, { theme: "none" }).length, 1);
    assert.equal(filterCatalog(ds, { state: "published" }).length, 2);
    assert.equal(filterCatalog(ds, { state: "incubating" }).length, 2);
    assert.deepEqual(filterCatalog(ds, { search: "rifiuti" }).map((d) => d.slug), ["b"]);
    assert.deepEqual(filterCatalog(ds, { sort: "name" }).map((d) => d.name), ["Alfa", "Beta rifiuti", "Delta", "Gamma"]);
    assert.equal(datasetHref({ page_url: null, has_card: true, url_slug: "z" }), "/schede/z");
    assert.equal(datasetHref({ page_url: null, has_card: false }), null);
    assert.deepEqual(themeBreakdown({ datasets: ds }, [{ slug: "sanita", name: "Sanità" }]), [{ slug: "sanita", name: "Sanità", total: 2, published: 1 }]);
  });
  it("pagine tematiche (D-U03-TEMI-01): stessi conteggi di #311, schede del catalogo, niente stili legacy", () => {
    const cat = { datasets: [
      { url_slug: "a", name: "Alfa", has_page: true, page_url: "/dataset/a", period: { start: 2012, end: 2020 }, source_id: "x", published: true },
      { url_slug: "b", name: "Beta", has_page: true, page_url: "/dataset/b", period: { start: 2018, end: 2024 }, source: "Fonte B", source_id: "y", published: true },
      { url_slug: "c", name: "Gamma", page_url: null, period: { start: 1990, end: 2030 }, source_id: "z" },
      { url_slug: "d", name: "Delta", has_page: true, page_url: "/dataset/d", period: null, source_id: "x", published: true },
    ] };
    const t = themeSummary({ datasets: ["a", "b", "c", "d", "missing"] }, cat);
    assert.deepEqual(t.datasets.map((d) => d.url_slug), ["a", "b", "d"], "solo dataset con pagina, nell'ordine di themes.json");
    assert.equal(t.period, "2012–2024", "un dataset senza periodo non produce NaN");
    assert.deepEqual(t.sources, ["x", "Fonte B"]);
    assert.equal(themeSummary({ datasets: ["c"] }, cat).period, "—");
    const html = card(cat.datasets[0], 3);
    assert.match(html, /<h3 class="dcl-card-title is-sm"><a href="\/dataset\/a">Alfa<\/a><\/h3>/);
    assert.match(card(cat.datasets[0]), /<h2 class="dcl-card-title/, "il catalogo resta a h2");
    const md = renderThemePage("it");
    assert.doesNotMatch(md, /style=|✅|🔬|class="card"|class="big"|^# /mu, "niente stili inline, emoji di stato, card legacy o H1 doppio");
    assert.match(md, /FileAttachment\("\.\.\/data\/themes\.json"\)/, "il tema resta letto da themes.json");
  });
  it("proiezione della mappa identica al prototipo", () => {
    assert.deepEqual(projectItaly(6.6, 47.15), [28, 20]);
    assert.deepEqual(projectItaly(12.49, 41.9), [168.2, 188]);
  });
});

describe("progetti", () => {
  const list = [
    { slug: "b", name: "Bilancio", status: "active", featured: false, domain: "finanza-pubblica", n_datasets: 3, clean_rows: 10, period: { end: 2020 }, datasets: [{ url_slug: "x", published: false }] },
    { slug: "a", name: "Appalti", status: "active", featured: true, domain: "finanza-pubblica", n_datasets: 1, clean_rows: 99, period: { end: 2026 }, datasets: [] },
    { slug: "c", name: "Costituzione", status: "reference", featured: false, domain: "politica", n_datasets: 9, clean_rows: 1, period: { end: 1948 }, datasets: [] },
  ];
  it("pubblicati secondo il catalogo Explorer, come nella pagina precedente", () => {
    assert.equal(withCatalogState(list, { datasets: [{ url_slug: "x", published: true }] })[0].n_published, 1);
  });
  it("filtri per stato, tema (dominio) e testo; ordinamenti della vecchia tabella", () => {
    assert.deepEqual(filterProjects(list).map((p) => p.slug), ["a", "b", "c"]);
    assert.deepEqual(filterProjects(list, { status: "reference" }).map((p) => p.slug), ["c"]);
    assert.deepEqual(filterProjects(list, { topic: "politica" }).map((p) => p.slug), ["c"]);
    assert.deepEqual(filterProjects(list, { query: "appalti" }).map((p) => p.slug), ["a"]);
    assert.deepEqual(filterProjects(list, { sort: "datasets" }).map((p) => p.slug), ["c", "b", "a"]);
    assert.deepEqual(filterProjects(list, { sort: "rows" }).map((p) => p.slug), ["a", "b", "c"]);
  });
});

describe("pagine istituzionali: ogni pagina dal suo componente TSX del prototipo", () => {
  const PAGES = {
    "metodo/index.md": ["Domanda, Scouting, Incubazione, Esplorazione", ["flusso", "ciclo-vita", "automazioni", "governance", "documentazione-tecnica", "glossario"]],
    "chi-siamo.md": ["Un progetto civico open source sui dati pubblici italiani", ["identita", "principi", "membri", "contributor", "collaboratori", "core-contributor", "licenza"]],
    "collaborazioni.md": ["In quali ambiti possiamo collaborare", []],
    "community.md": ["Partecipare e contribuire a DataCivicLab", ["come-partecipare", "etichette", "ruoli", "canali"]],
    "contatti.md": ["Canali ufficiali e compositore di Domanda civica", []],
  };
  for (const [f, [h1, ids]] of Object.entries(PAGES)) {
    it(f, () => {
      const t = read(`../src/${f}`);
      assert.match(t, /<div id="dcl-main-content" class="dcl-page dcl-inst">/);
      assert.ok(t.includes(`<h1 class="dcl-h1">${h1}</h1>`), h1);
      for (const id of ids) {
        assert.ok(t.includes(`id="${id}"`), `sezione ${id}`);
        assert.ok(t.includes(`href="#${id}"`), `indice ${id}`);
      }
      assert.ok(!/^# /m.test(t));
      assert.ok(!/discord\.gg\/ppmxB98cZ/.test(t), "canale Discord del sito live (U-04), non quello del prototipo");
    });
  }
  it("Documentazione: generata da build_docs.mjs dal solo manifest, con le guide versionate", async () => {
    const { renderIndex } = await import("../scripts/build_docs.mjs");
    const html = renderIndex([{ group: "Iniziare", title: "Guida", description: "D", path: "/metodo/documentazione/guida" }]);
    for (const id of ["strumenti", "contratto", "guide", "console-sql"]) assert.ok(html.includes(`id="${id}"`), id);
    assert.match(html, /href="\/metodo\/documentazione\/guida"/);
    assert.match(html, /is-pending" title="Strumenti tecnici del laboratorio"><span>Console SQL in Lab Ops · non disponibile</, "Console SQL e Lab Ops non sono link rotti");
    assert.doesNotMatch(html, /aria-disabled/);
  });
});

describe("pagine istituzionali: parti dinamiche", async () => {
  const { civicQuestionMarkdown, composerState, personCard, collabEvidence, initials } = await import("../src/import/institutional.js");
  it("compositore: testo del prototipo, validazione e link precompilato della versione precedente", () => {
    const empty = composerState({ title: "", territory: "", sources: "", context: "" });
    assert.equal(empty.valid, false);
    assert.equal(empty.prefilled, false);
    assert.match(empty.text, /## \[Titolo della domanda civica\]/);
    const ok = composerState({ title: "Quanto si spende per la sanità?", territory: "", sources: "", context: "Serve un confronto." });
    assert.equal(ok.valid, true);
    assert.match(ok.url, /discussions\/new\?category=Domanda&title=/);
    assert.match(civicQuestionMarkdown({ title: "T", date: "2026-12-03" }), /Data bozza:\*\* 2026-12-03/);
  });
  it("persone: ruoli nell'ordine del prototipo, campi vuoti omessi", () => {
    const html = personCard({ id: "x", displayName: "Zio Gabber", roles: ["reviewer", "maintainer"], links: { github: "https://github.com/x" } });
    assert.ok(html.indexOf("Maintainer") < html.indexOf("Reviewer"));
    assert.ok(!html.includes("dcl-person-main\"><div><h3 class=\"dcl-h3-base\">undefined"));
    assert.equal(initials({ displayName: "Matteo Cavo" }), "MC");
  });
  it("evidenze delle Collaborazioni: solo conteggi reali", () => {
    const k = collabEvidence({ catalog: { total: 5, published: 2, datasets: [{ has_card: true }, {}] }, projects: { projects: [1, 2, 3] } });
    assert.deepEqual(k.map((x) => x.value), ["3", "5", "2", "1"]);
  });
});

describe("cornici di pagina (guide, dataset, schede, temi, viste)", () => {
  const catalog = {
    updated_at: "2026-12-01T00:00:00",
    datasets: [
      { slug: "x_base", url_slug: "x-base", name: "X Base", page_url: null, published: true, theme: "t", theme_name: "Tema T", period: { start: 2020, end: 2024 }, source_id: "ispra", tags: ["a"] },
      { slug: "x", url_slug: "x", name: "X curato", has_page: true, page_url: "/dataset/x", has_card: true, published: true, theme: "t", theme_name: "Tema T", period: { start: 2010, end: 2024 }, source_id: "ispra", tags: [] },
    ],
  };
  const frames = buildFrames({
    catalog,
    themes: [{ slug: "t", name: "Tema T", description: "Desc", datasets: ["x"] }],
    manifest: { pages: [{ path: "/metodo/documentazione/g", title: "Glossario", description: "Termini" }] },
    crossViews: [{ path: "/cross-views/v", title: "Vista", description: "D", datasets: ["x"] }],
  });
  it("una cornice per guide, dataset, schede, temi e viste, dai metadati esistenti", () => {
    for (const p of ["/metodo/documentazione/g", "/dataset/x", "/schede/x", "/temi/t", "/cross-views/v", "/schede/"]) assert.ok(frames[p], p);
    assert.equal(frames["/dataset/x"].meta[1], "x", "vince la voce del catalogo con lo stesso slug della pagina");
  });
  it("nessun download e nessuna licenza non verificata", () => {
    const html = renderFrameBand(frames["/dataset/x"]) + renderFrameAside(frames["/dataset/x"]);
    assert.ok(!/download=|\.csv|\.parquet|CC BY|CC0|IODL/i.test(html));
    assert.match(html, /non dichiarata/);
    assert.match(html, /Pubblichiamo solo download verificati\./);
  });
  it("titolo: quello curato della pagina dataset, quello dei metadati per le pagine dinamiche", () => {
    assert.equal(frameTitle(frames["/dataset/x"], "Rifiuti urbani nei comuni"), "Rifiuti urbani nei comuni");
    assert.equal(frameTitle(frames["/temi/t"], "Tema"), "Tema T");
  });
  it("front matter delle viste incrociate", () => {
    const fm = ["---", 'title: "A"', "datasets:", "  - x", "  - y", "---", ""].join(String.fromCharCode(10));
    assert.deepEqual(readFrontMatter(fm), { title: "A", datasets: ["x", "y"] });
  });
});

describe("helper e stili", () => {
  it("escapeHtml", () => {
    assert.equal(escapeHtml(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });
  it("il footer di Framework replicato per le altre pagine", () => {
    const html = frameworkDefaultFooter(new Date(2026, 11, 3, 9, 5, 7));
    assert.equal(html, 'Built with <a href="https://observablehq.com/" target="_blank">Observable</a> on <a title="2026-12-03T09:05:07">Dec 3, 2026</a>.');
  });
  it("shell.css: nessun colore hardcoded, solo token con fallback su variabili", () => {
    const body = read("../src/shell.css").replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(body));
    assert.match(body, /min-height: 44px/);
    assert.match(body, /prefers-reduced-motion/);
  });
  it("progetti: l'ordinamento non sfora il viewport a 320 px (review #326)", () => {
    const body = read("../src/shell.css");
    const sort = body.match(/\.dcl-proj-sort \{[^}]*\}/)[0];
    assert.match(sort, /max-width: 100%/);
    assert.match(sort, /flex-wrap: wrap/);
    assert.match(body, /\.dcl-proj-sort \.dcl-select \{[^}]*min-width: 0;/);
  });
  it("homepage: niente sidebar né indice", () => {
    const fm = read("../src/index.md").split("---")[1];
    assert.match(fm, /sidebar: false/);
    assert.match(fm, /toc: false/);
  });
});

// U-02 lotto C: SHA dello snapshot nel footer (SNAPSHOTS.md §6.5).
describe("snapshot dei dati nel footer", () => {
  const SHA = "0123456789abcdef0123456789abcdef01234567";
  it("mostra lo SHA breve con il link al commit di snapshots, sottolineato e con nome accessibile", () => {
    const html = renderShellFooter({ path: "/", updatedAt: "2026-12-01", snapshot: { sha: SHA } });
    assert.ok(html.includes(`Codice, metodi e standard aperti<br><span class="dcl-foot-snapshot">Snapshot dei dati <a href="https://github.com/dataciviclab/data-explorer/tree/${SHA}" target="_blank" rel="noopener noreferrer" title="${SHA}" aria-label="Snapshot dei dati 0123456 (si apre in una nuova scheda)">0123456</a></span></p>`));
  });
  it("in inglese usa «Data snapshot» e i testi della lingua (U-05)", () => {
    const html = renderShellFooter({ path: "/en/about", updatedAt: "2026-12-01", snapshot: { sha: SHA } });
    assert.ok(html.includes(`<span class="dcl-foot-snapshot">Data snapshot <a href="https://github.com/dataciviclab/data-explorer/tree/${SHA}" target="_blank" rel="noopener noreferrer" title="${SHA}" aria-label="Data snapshot 0123456 (opens in a new tab)">0123456</a></span>`));
  });
  it("assente nel percorso con i loader o con uno SHA non valido", () => {
    assert.ok(!renderShellFooter({ path: "/" }).includes("dcl-foot-snapshot"));
    assert.equal(snapshotFooterLine({ sha: "main" }), "");
    assert.equal(snapshotFooterLine(null), "");
  });
});
