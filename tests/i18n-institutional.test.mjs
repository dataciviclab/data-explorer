/**
 * i18n-institutional.test.mjs — lotto 2 di U-05 (D-G): pagine istituzionali
 * inglesi (/en/about, /en/collaborations, /en/community, /en/contacts,
 * /en/methodology/). Completezza, rotte IT/EN, selettore, link, marcatori
 * delle pagine italiane e parti dinamiche bilingui.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { ROUTE_TABLE, counterpartHref, localizedHref, publishedEnglishPaths, resolveRoute } from "../src/import/i18n/routes.js";
import { italianMarker } from "../src/import/i18n/strings.js";
import { languageSwitcher, renderShellHeader } from "../scripts/shell.mjs";
import { INST_TEXT, civicQuestionMarkdown, collabEvidence, composerState, personCard, profileField } from "../src/import/institutional.js";
import { STRINGS } from "../src/import/i18n/strings.js";
import { HOME_TEXT } from "../src/import/home.js";
import { NEUTRAL_INSTITUTIONAL } from "./i18n-neutral.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (f) => readFileSync(join(ROOT, f), "utf-8");

/** Coppie del lotto 2: id della rotta, sorgente italiana, sorgente inglese. */
const PAGES = [
  { id: "about", it: "src/chi-siamo.md", en: "src/en/about.md", itPath: "/chi-siamo", enPath: "/en/about" },
  { id: "collaborations", it: "src/collaborazioni.md", en: "src/en/collaborations.md", itPath: "/collaborazioni", enPath: "/en/collaborations" },
  { id: "community", it: "src/community.md", en: "src/en/community.md", itPath: "/community", enPath: "/en/community" },
  { id: "contacts", it: "src/contatti.md", en: "src/en/contacts.md", itPath: "/contatti", enPath: "/en/contacts" },
  { id: "methodology", it: "src/metodo/index.md", en: "src/en/methodology/index.md", itPath: "/metodo/", enPath: "/en/methodology/" },
];

const strip = (s) => s.replace(/^---[\s\S]*?---/, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/```js[\s\S]*?```/g, "").replace(/<!--[\s\S]*?-->/g, "");
const segments = (file) => {
  const s = strip(read(file));
  const text = s.split(/<[^>]+>/).map((x) => x.trim()).filter(Boolean);
  const attrs = [...s.matchAll(/(?:title|aria-label|placeholder|content)="([^"]+)"/g)].map((m) => m[1]);
  return new Set([...text, ...attrs]);
};

/**
 * Testi uguali nelle due lingue per natura: nomi ufficiali, nomi di strumenti
 * e di file, etichette tecniche di stato, numeri, punteggiatura. Tutto il resto
 * di una pagina inglese deve differire dalla controparte italiana.
 */
// Allowlist documentata e condivisa: tests/i18n-neutral.mjs (solo nomi propri,
// identificatori e termini tecnici, mai prosa).
const NEUTRAL = NEUTRAL_INSTITUTIONAL;

describe("lotto 2: rotte e pagine", () => {
  it("le cinque pagine istituzionali sono tradotte e hanno la loro pagina", () => {
    for (const p of PAGES) {
      const route = ROUTE_TABLE.find((r) => r.id === p.id);
      assert.equal(route.translated, true, p.id);
      assert.equal(route.it, p.itPath, p.id);
      assert.equal(route.en, p.enPath, p.id);
      assert.ok(existsSync(join(ROOT, p.en)), p.en);
      assert.ok(publishedEnglishPaths().includes(p.enPath), p.enPath);
    }
    // Restano non tradotte, e quindi fuori dalla sitemap, tutte le altre rotte con
    // parte inglese, salvo quelle dei lotti successivi (lotto 3, blocco 1:
    // Esplora e Catalogo, verificate in tests/i18n-lotto3-b1.test.mjs).
    // Lotto 4: documentazione e guide (tests/i18n-lotto4.test.mjs).
    const LATER = new Set(["explorer", "catalog", "catalog-detail", "themes", "data-cards", "data-card", "projects", "project-detail", "documentation", "documentation-guide", "observatories", "source-detail", "visualizations"]);
    const others = ROUTE_TABLE.filter((r) => r.id !== "home" && !PAGES.some((p) => p.id === r.id) && !LATER.has(r.id));
    assert.ok(others.length >= 2); // project-ecosystem, dataset
    for (const r of others) assert.equal(r.translated, false, r.id);
    assert.deepEqual([...publishedEnglishPaths()].sort(), ["/en/", "/en/explore", "/en/catalog", "/en/data-cards/", "/en/projects/", "/en/methodology/documentation/", "/en/observatories", "/en/visualizations", ...PAGES.map((p) => p.enPath)].sort());
  });

  it("corrispondenza IT/EN in entrambe le direzioni, anche con slash e index", () => {
    for (const p of PAGES) {
      assert.equal(counterpartHref(p.itPath, "en"), p.enPath, p.itPath);
      assert.equal(counterpartHref(p.enPath, "it"), p.itPath, p.enPath);
      assert.deepEqual([resolveRoute(p.enPath)?.route.id, resolveRoute(p.enPath)?.locale], [p.id, "en"]);
    }
    assert.equal(counterpartHref("/metodo/index", "en"), "/en/methodology/");
    assert.equal(counterpartHref("/en/methodology/index.html", "it"), "/metodo/");
    // Lotto 4: la documentazione ha la controparte inglese; le guide non tradotte no.
    assert.equal(counterpartHref("/metodo/documentazione/", "en"), "/en/methodology/documentation/");
    assert.equal(counterpartHref("/metodo/documentazione/guida-di-prova", "en"), null);
  });

  it("i link italiani verso le pagine tradotte passano da soli all'inglese", () => {
    for (const p of PAGES) assert.deepEqual(localizedHref(p.id, "en"), { href: p.enPath, hreflang: "en" });
    assert.deepEqual(localizedHref("documentation", "en"), { href: "/en/methodology/documentation/", hreflang: "en" });
    assert.deepEqual(localizedHref("documentation-guide", "en", { slug: "guida-di-prova" }), { href: "/metodo/documentazione/guida-di-prova", hreflang: "it" });
  });
});

describe("lotto 2: selettore lingua e shell", () => {
  it("selettore: link reale fra le due versioni della stessa pagina", () => {
    for (const p of PAGES) {
      assert.match(languageSwitcher(p.itPath), new RegExp(`<a class="dcl-lang-btn" href="${p.enPath}" hreflang="en" lang="en" title="English" data-dcl-lang="en">en</a>`), p.itPath);
      assert.match(languageSwitcher(p.enPath), new RegExp(`<a class="dcl-lang-btn" href="${p.itPath}" hreflang="it" lang="it" title="Italiano" data-dcl-lang="it">it</a>`), p.enPath);
      assert.match(languageSwitcher(p.enPath), /<span class="dcl-lang-btn" aria-current="true" lang="en" title="English">en<\/span>/);
    }
    // Le guide non tradotte restano con EN «in arrivo» (D-G, [U05-L1-GO]).
    assert.match(languageSwitcher("/metodo/documentazione/guida-di-prova"), /class="dcl-lang-btn is-pending" lang="en"/);
  });

  it("shell inglese: voce corrente, skip link, nessun marcatore sulle pagine tradotte", () => {
    const header = renderShellHeader({ path: "/en/about", title: "About & team" });
    assert.match(header, /<a class="dcl-lab-item" href="\/en\/about" aria-current="page">/);
    assert.match(header, /<a class="dcl-nav-link" href="\/en\/methodology\/">Methodology<\/a>/);
    assert.match(header, /<a class="dcl-cta" href="\/en\/contacts">Ask a question<\/a>/);
    const nav = header.replace(/<div class="dcl-lang"[\s\S]*?<\/div>/, "");
    assert.doesNotMatch(nav, /href="\/(chi-siamo|collaborazioni|community|contatti|metodo\/)"/);
    const shell = renderShellHeader({ path: "/en/methodology/index", title: "Methodology" });
    assert.match(shell, /<a class="dcl-skip" href="#dcl-main-content">Skip to main content<\/a>/);
    assert.match(renderShellHeader({ path: "/en/methodology/index" }), /<a class="dcl-nav-link" href="\/en\/methodology\/" aria-current="page">Methodology<\/a>/);
  });
});

describe("lotto 2: contenuti", () => {
  for (const p of PAGES) {
    it(`${p.enPath}: stessa struttura della pagina italiana, nessun testo italiano visibile`, () => {
      const tags = (file) => (read(file).match(/<(section|h1|h2|h3|table|dl|ol|form|input|textarea|button)\b/g) || []).join(",");
      assert.equal(tags(p.en), tags(p.it));
      const ids = (file) => [...read(file).matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]).join(",");
      assert.equal(ids(p.en), ids(p.it), "stessi anchor e stessi id dei moduli");
      const it = segments(p.it);
      const en = segments(p.en);
      assert.deepEqual([...it].filter((x) => en.has(x) && !NEUTRAL.has(x)), []);
    });

    it(`${p.enPath}: link interni in inglese esistenti, link italiani con hreflang e « · IT»`, () => {
      const md = read(p.en);
      const marker = italianMarker("en");
      const links = [...md.matchAll(/<a [^>]*href="([^"#]*)(#[^"]*)?"[^>]*>([\s\S]*?)<\/a>/g)];
      assert.ok(links.length >= 2);
      for (const [tag, href, , body] of links) {
        if (!href) continue;
        if (href.startsWith("/en")) {
          const found = resolveRoute(href);
          assert.ok(found?.route.translated && found.locale === "en", tag);
          assert.doesNotMatch(tag, /hreflang=/, tag);
        } else if (href.startsWith("/")) {
          assert.match(tag, /hreflang="it"/, tag);
          assert.ok(body.includes(marker.trim()), `marcatore mancante: ${tag}`);
        } else if (/hreflang="it"/.test(tag)) {
          assert.ok(body.includes(marker.trim()), `marcatore mancante: ${tag}`);
        }
      }
    });

    it(`${p.enPath}: front matter e moduli dati in inglese, stessi dati della pagina italiana`, () => {
      const md = read(p.en);
      assert.doesNotMatch(md.match(/^---[\s\S]*?---/)[0], /[àèéìòù]|Chi |Contatti|Metodo"/);
      for (const m of read(p.it).matchAll(/FileAttachment\("\.\/data\/([^"]+)"\)/g)) {
        assert.ok(md.includes(`FileAttachment("../data/${m[1]}")`), m[1]);
      }
      if (/mount\w+\(/.test(md)) assert.match(md, /mount\w+\((?:"en"|\w+, "en"|\{[^}]*locale: "en"\})\);/);
    });
  }

  it("«Domanda» resta il nome reale della categoria GitHub, marcato lang=\"it\"", () => {
    for (const p of PAGES) {
      const md = strip(read(p.en));
      for (const m of md.matchAll(/«Domanda»/g)) {
        assert.equal(md.slice(m.index - 16, m.index), '<span lang="it">', p.en);
      }
    }
  });
});

describe("lotto 2: parti dinamiche bilingui (institutional.js)", () => {
  const person = { id: "x", fullName: "Ada Lovelace", displayName: "ada", roles: ["maintainer"], links: { github: "https://github.com/x", website: "https://x.org" } };

  it("italiano invariato (valore predefinito)", () => {
    assert.match(personCard(person), /aria-label="Ruoli operativi GitHub"/);
    assert.match(personCard(person), /<span>Sito web<\/span>/);
    assert.equal(civicQuestionMarkdown({}).split("\n")[0], "## [Titolo della domanda civica]");
    assert.match(civicQuestionMarkdown({}), /- \*\*Categoria GitHub Discussions:\*\* Domanda/);
    assert.deepEqual(composerState({ title: "breve", territory: "", sources: "", context: "" }).errors,
      ["Il titolo deve avere almeno 10 caratteri.", "Descrivi il contesto e la rilevanza pubblica."]);
  });

  it("inglese: etichette, Markdown e messaggi tradotti, categoria reale invariata", () => {
    assert.match(personCard(person, "en"), /aria-label="GitHub operational roles"/);
    assert.match(personCard(person, "en"), /<span>Website<\/span>/);
    const md = civicQuestionMarkdown({ date: "2026-12-10" }, "en");
    assert.equal(md.split("\n")[0], "## [Civic question title]");
    assert.match(md, /- \*\*Scope \/ Territory:\*\* Italy \/ to be defined/);
    assert.match(md, /- \*\*GitHub Discussions category:\*\* Domanda/);
    assert.match(md, /- \*\*Draft date:\*\* 2026-12-10/);
    assert.match(md, /### Context and public relevance/);
    const state = composerState({ title: "breve", territory: "", sources: "", context: "" }, "en");
    assert.deepEqual(state.errors, ["The title must be at least 10 characters long.", "Describe the context and its public relevance."]);
    assert.ok(composerState({ title: "A question long enough", territory: "", sources: "", context: "Why" }, "en").url.includes("category=Domanda"));
  });

  it("evidenze delle Collaborazioni: stesse fonti, numeri en-GB", () => {
    const catalog = { total: 12345, published: 45, datasets: [{ has_card: true }, { has_card: false }] };
    const projects = { projects: [{}, {}] };
    const it = collabEvidence({ catalog, projects });
    const en = collabEvidence({ catalog, projects, locale: "en" });
    assert.deepEqual(it.map((k) => k.label), ["Schede progetto", "Dataset nel catalogo", "Dataset pubblicati", "Schede dataset"]);
    assert.deepEqual(en.map((k) => k.label), ["Project sheets", "Datasets in the catalogue", "Published datasets", "Dataset sheets"]);
    assert.equal(it[1].value, "12.345");
    assert.equal(en[1].value, "12,345");
    assert.deepEqual(it.map((k) => k.source), ["Catalogo progetti", "Catalogo dataset", "Catalogo dataset", "Schede dataset"]);
    assert.deepEqual(en.map((k) => k.source), ["Project catalogue", "Dataset catalogue", "Dataset catalogue", "Dataset sheets"]);
  });

  it("dizionario delle parti dinamiche: stesse chiavi, nessun valore vuoto", () => {
    assert.deepEqual(Object.keys(INST_TEXT.en).sort(), Object.keys(INST_TEXT.it).sort());
    for (const v of Object.values(INST_TEXT.en)) assert.ok(String(v).trim());
  });
});

describe("lotto 2: profili, en-GB e categoria «Domanda» (GO di Matteo)", () => {
  it("campi facoltativi dei profili: _en se presente, altrimenti italiano marcato; italiano invariato", () => {
    const p = { id: "x", displayName: "x", roles: ["reviewer"], role: "Analista dati", bio: "Si occupa di finanza pubblica.", skills: ["SQL", "finanza pubblica"] };
    const en = personCard(p, "en");
    const mk = `<span lang="en">${italianMarker("en")}</span>`;
    assert.ok(en.includes(`<div class="dcl-text-xs is-strong" lang="it">Analista dati${mk}</div>`), en);
    assert.ok(en.includes(`<p class="dcl-text-xs" lang="it">Si occupa di finanza pubblica.${mk}</p>`), en);
    assert.match(en, /<div class="dcl-proj-topics" lang="it">.*finanza pubblica<\/span><span lang="en"> <span class="dcl-pending-label"/);
    assert.ok(personCard({ ...p, role_en: "Data analyst" }, "en").includes('<div class="dcl-text-xs is-strong">Data analyst</div>'));
    assert.deepEqual(profileField({ skills_en: [] , skills: ["a"] }, "skills", "en").lang, ' lang="it"');
    const it = personCard(p);
    assert.ok(it.includes('<div class="dcl-text-xs is-strong">Analista dati</div>'));
    assert.doesNotMatch(it, /lang=|dcl-sr-only/);
    // Profili attuali: nessun campo editoriale, nessun marcatore.
    const team = JSON.parse(read("src/data/team.json"));
    for (const m of team.members) assert.doesNotMatch(personCard(m, "en"), /lang="it"/, m.id);
  });

  it("testi inglesi visibili in en-GB (shell, homepage, pagine istituzionali)", () => {
    const US = /\b(catalogs?|visualizations?|organizations?|organized|licenses?|labeled|colors?|centers?|prioritiz\w*|normaliz\w*|recogniz\w*|centraliz\w*|analyz\w*)\b/i;
    const values = (node) => Object.values(node).flatMap((v) => (v && typeof v === "object" ? values(v) : typeof v === "function" ? [v(1, 2, 3)] : [String(v)]));
    // `{license}` è un segnaposto del dizionario, non testo.
    for (const v of [...values(STRINGS.en), ...values(HOME_TEXT.en), ...values(INST_TEXT.en)]) assert.doesNotMatch(v.replace(/\bcatalog\.json\b|\{license\}/g, ""), US, v);
    const visible = (file) => strip(read(file)).replace(/<[^>]*\b(?:href|data-dcl-route|id|class)="[^"]*"[^>]*>/g, " ").split(/<[^>]+>/).join(" ");
    for (const f of ["src/en/index.md", ...PAGES.map((p) => p.en)]) {
      const text = visible(f).replace(/\bcatalog\.json\b|\bLICENSE\b/g, "");
      assert.doesNotMatch(text, US, f);
    }
  });

  it("homepage inglese: «Domanda» è il nome reale della categoria, mai «Question»", () => {
    const md = read("src/en/index.md");
    assert.doesNotMatch(md, /«Question»/);
    assert.equal((md.match(/<span lang="it">«Domanda»<\/span>/g) || []).length, 3);
    assert.match(md, /GitHub Discussions · <span lang="it">«Domanda»<\/span> category/);
  });
});
