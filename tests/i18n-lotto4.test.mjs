/**
 * U-05 lotto 4 (D-G): documentazione tecnica e guide in inglese.
 *
 * Controlli bloccanti in CI (D-L4-2): ogni testo inglese in
 * `catalog/i18n/docs/en/<slug>.md` si riferisce al sorgente italiano attuale
 * (`source_sha256` = sha256 del sorgente nel manifest) e la pagina generata
 * corrisponde a quella registrata. Se `npm run docs` aggiorna una guida
 * italiana tradotta, la CI fallisce finché la traduzione non è rivista.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { loadSources, loadTranslations, orphanEnPages, renderIndex } from "../scripts/build_docs.mjs";
import { attributionBlock, parseFrontmatter, renderPage, rewriteLinks } from "../scripts/lib/content.mjs";
import { breadcrumbItems, languageSwitcher } from "../scripts/shell.mjs";
import { buildFrames } from "../scripts/frames.mjs";
import { counterpartHref, routeById } from "../src/import/i18n/routes.js";
import { flatKeys, italianMarker } from "../src/import/i18n/strings.js";
import { LICENCE_EN, TEXT, licenceLabelEn } from "../src/import/pages/documentation.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf-8");
const sha256 = (s) => createHash("sha256").update(s).digest("hex");
const manifest = JSON.parse(read("catalog/content-manifest.json"));
const pagesEn = manifest.pages_en || [];
const enOf = (slug) => pagesEn.find((x) => x.slug === slug);
const untranslated = () => manifest.pages.filter((x) => !enOf(x.slug));
const translations = loadTranslations();
const EN_DIR = "src/en/methodology/documentation";

describe("lotto 4: testi inglesi e provenienza (controllo bloccante)", () => {
  it("le guide tradotte sono esattamente gli slug della rotta documentation-guide", () => {
    assert.deepEqual(Object.keys(translations).sort(), [...routeById("documentation-guide").slugs].sort());
  });

  it("ogni testo inglese si riferisce al sorgente italiano attuale (source_sha256)", () => {
    for (const [slug, tr] of Object.entries(translations)) {
      const page = manifest.pages.find((p) => p.slug === slug);
      assert.ok(page, `${slug}: guida assente dal manifest`);
      assert.match(tr.sourceSha256, /^[0-9a-f]{64}$/, `${slug}: source_sha256 mancante`);
      assert.equal(tr.sourceSha256, page.source.sha256, `${slug}: traduzione non allineata al sorgente italiano, da aggiornare e rivedere`);
      assert.equal(enOf(slug)?.source_sha256, tr.sourceSha256, `${slug}: manifest non rigenerato (npm run docs)`);
    }
  });

  it("le pagine inglesi generate corrispondono al manifest e non ce ne sono altre", () => {
    const files = readdirSync(join(ROOT, EN_DIR)).filter((f) => f.endsWith(".md") && f !== "index.md").sort();
    assert.deepEqual(files, Object.keys(translations).map((s) => `${s}.md`).sort());
    for (const p of pagesEn) {
      assert.equal(p.path, `/en/methodology/documentation/${p.slug}`);
      assert.equal(sha256(read(`${EN_DIR}/${p.slug}.md`)), p.page_sha256, `${p.slug}: pagina inglese modificata a mano o non rigenerata`);
    }
  });

  it("manifest additivo: `pages_en` a parte, le voci italiane intatte", () => {
    assert.equal(manifest.version, 2);
    assert.deepEqual(Object.keys(manifest), ["version", "pages", "warnings", "pages_en"]);
    for (const p of pagesEn) assert.deepEqual(Object.keys(p), ["slug", "title", "description", "path", "source_sha256", "page_sha256"]);
    for (const p of manifest.pages) {
      assert.deepEqual(Object.keys(p), ["slug", "title", "description", "group", "path", "source", "page_sha256"]);
      assert.equal(p.path, `/metodo/documentazione/${p.slug}`);
    }
  });

  it("le pagine inglesi versionate sono quelle che il generatore produce oggi (FU-384-L3)", () => {
    // Rigenera ogni guida inglese dal testo versionato: una modifica al template
    // (content.mjs) senza `npm run docs` non passa inosservata.
    const cfg = loadSources();
    for (const src of cfg.sources) {
      const pageByPath = Object.fromEntries(src.pages.map((p) => [p.path, `/metodo/documentazione/${p.slug}`]));
      for (const page of src.pages) {
        const tr = translations[page.slug];
        if (!tr) continue;
        const commit = manifest.pages.find((p) => p.slug === page.slug).source.commit;
        const { page: text } = renderPage({
          raw: tr.raw,
          source: { ...page, repo: src.repo, ref: src.ref },
          linkMap: cfg.linkMap,
          pageByPath,
          hasFile: () => true,
          license: src.license,
          locale: "en",
          commit,
        });
        assert.equal(text, read(`${EN_DIR}/${page.slug}.md`), `${page.slug}: pagina inglese non rigenerata dopo una modifica al template`);
      }
    }
  });

  it("le pagine inglesi senza testo versionato vengono rimosse dalla sincronizzazione (FU-384-L2)", () => {
    const dir = mkdtempSync(join(tmpdir(), "dcl-en-orphans-"));
    for (const f of ["index.md", "glossario.md", "vecchia-guida.md", "note.txt"]) writeFileSync(join(dir, f), "x");
    assert.deepEqual(orphanEnPages(dir, ["glossario"]), ["vecchia-guida.md"]);
    assert.deepEqual(orphanEnPages(join(dir, "assente"), []), []);
  });

  it("licenza senza etichetta inglese: originale marcato come italiano (FU-384-L1)", () => {
    const known = Object.keys(LICENCE_EN)[0];
    assert.equal(licenceLabelEn(known, italianMarker("en")), LICENCE_EN[known]);
    const other = "CC BY 4.0, licenza della fonte";
    const out = licenceLabelEn(other, italianMarker("en"));
    assert.ok(out.startsWith(`<span lang="it">${other}</span>`), out);
    assert.ok(out.includes("· IT"), out);
    const attr = TEXT.en.attribution({ url: "https://example.org", label: "x", licence: { url: "https://example.org/l", label: other }, commit: "abcdef0", marker: italianMarker("en") });
    assert.match(attr, /Licence: <a href="https:\/\/example.org\/l"><span lang="it">CC BY 4.0, licenza della fonte<\/span>/);
  });

  it("comandi identici all'italiano, commenti tradotti (D-L4-11)", () => {
    const commands = (md) => [...md.matchAll(/```(\w*)\n([\s\S]*?)```/g)]
      .filter((m) => m[1] !== "text")
      .map((m) => m[2].split("\n").map((l) => l.replace(/\s+#.*$/, "").trimEnd()).filter((l) => l && !/^\s*#/.test(l)).join("\n"));
    for (const slug of Object.keys(translations)) {
      const it = parseFrontmatter(read(`src/metodo/documentazione/${slug}.md`)).body;
      const en = parseFrontmatter(read(`${EN_DIR}/${slug}.md`)).body;
      assert.deepEqual(commands(en), commands(it), slug);
    }
  });
});

describe("lotto 4: un solo template IT/EN", () => {
  it("indice italiano identico all'artefatto pubblicato (G1)", () => {
    assert.equal(renderIndex(manifest.pages), read("src/metodo/documentazione/index.md"));
  });

  it("indice inglese generato dallo stesso template e allineato al manifest", () => {
    assert.equal(renderIndex(manifest.pages, "en", pagesEn), read(`${EN_DIR}/index.md`));
  });

  it("testi del template con le stesse chiavi nelle due lingue", () => {
    assert.deepEqual(flatKeys(TEXT.en).sort(), flatKeys(TEXT.it).sort());
    assert.equal(TEXT.en.tools.length, TEXT.it.tools.length);
    assert.deepEqual(TEXT.en.toc.map(([id]) => id), TEXT.it.toc.map(([id]) => id));
  });

  it("indice inglese: guide tradotte in inglese, le altre italiane con lingua e « · IT»", () => {
    const html = read(`${EN_DIR}/index.md`);
    for (const slug of Object.keys(translations)) assert.match(html, new RegExp(`href="/en/methodology/documentation/${slug}"`));
    for (const p of untranslated()) {
      assert.match(html, new RegExp(`<a class="dcl-rel" href="${p.path}" hreflang="it"><span class="dcl-rel-text"><span class="dcl-rel-name"><span lang="it">`), p.slug);
    }
    assert.doesNotMatch(html, /in arrivo|Guide versionate|Strumenti open source/);
  });

  it("attribuzione inglese: originale italiano, commit e prevalenza dell'italiano (D-L4-6)", () => {
    const it = attributionBlock({ repo: "o/r", ref: "main", path: "docs/x.md", license: { url: "u", label: "MIT, file LICENSE del repository di origine (© 2026 DataCivicLab)" } });
    assert.match(it, /Fonte: <a href="https:\/\/github.com\/o\/r\/blob\/main\/docs\/x.md">o\/r\/docs\/x.md<\/a>\. Licenza: /);
    const en = attributionBlock({ repo: "o/r", ref: "main", path: "docs/x.md", license: { url: "u", label: "MIT, file LICENSE del repository di origine (© 2026 DataCivicLab)" }, locale: "en", commit: "996a7c4de21e" });
    assert.match(en, /Source: <a href="[^"]+" hreflang="it">o\/r\/docs\/x.md <span class="dcl-pending-label"/);
    assert.match(en, /\(Italian original, commit 996a7c4\)\. Licence: <a href="u">MIT, LICENSE file in the source repository/);
    assert.match(en, /the Italian original prevails\./);
  });

  it("link delle guide inglesi: tradotte in inglese, non tradotte in italiano marcato, GitHub invariato (D-L4-9)", () => {
    const linkMap = { "/docs/glossario/": "/metodo/documentazione/glossario", "/docs/guida-di-prova/": "/metodo/documentazione/guida-di-prova" };
    const opts = { sourcePath: "docs/a.md", repo: "o/r", ref: "main", linkMap, locale: "en" };
    const { text } = rewriteLinks("[G](/docs/glossario/) [L](/docs/guida-di-prova/) [W](../workspace/README.md) [I](https://github.com/o/r/issues)", opts);
    assert.match(text, /\[G\]\(\/en\/methodology\/documentation\/glossario\)/);
    assert.match(text, /<a href="\/metodo\/documentazione\/guida-di-prova" hreflang="it">L <span class="dcl-pending-label" aria-hidden="true">· IT<\/span>/);
    assert.match(text, /<a href="https:\/\/github.com\/o\/r\/blob\/main\/workspace\/README.md" hreflang="it">W /);
    assert.match(text, /\[I\]\(https:\/\/github.com\/o\/r\/issues\)/);
    const itText = rewriteLinks("[G](/docs/glossario/)", { ...opts, locale: "it" }).text;
    assert.equal(itText, "[G](/metodo/documentazione/glossario)");
  });
});

describe("lotto 4: shell, cornici e pagine dei lotti precedenti", () => {
  it("selettore, briciole e cornici delle guide inglesi", () => {
    assert.match(languageSwitcher("/metodo/documentazione/glossario"), /href="\/en\/methodology\/documentation\/glossario" hreflang="en"/);
    assert.match(languageSwitcher("/en/methodology/documentation/glossario"), /href="\/metodo\/documentazione\/glossario" hreflang="it"/);
    assert.deepEqual(breadcrumbItems("/en/methodology/documentation/glossario", "Glossary"), [
      ["Home", "/en/"], ["Methodology", "/en/methodology/"], ["Technical documentation", "/en/methodology/documentation/"], ["Glossary", null],
    ]);
    assert.deepEqual(breadcrumbItems("/metodo/documentazione/glossario", "Glossario"), [
      ["Home", "/"], ["Metodo", "/metodo/"], ["Documentazione tecnica", "/metodo/documentazione/"], ["Glossario", null],
    ], "italiano invariato");
    const frames = buildFrames({ catalog: { datasets: [] }, manifest });
    const en = frames["/en/methodology/documentation/glossario"];
    assert.equal(en.eyebrow, "Methodology · technical documentation");
    assert.equal(en.title, "Glossary");
    assert.deepEqual(en.aside.related.map(([, href]) => href), ["/en/methodology/documentation/", "/en/methodology/", "/en/methodology/documentation/come-contribuire"]);
    assert.deepEqual(frames["/metodo/documentazione/glossario"].aside.related, [
      ["Documentazione tecnica", "/metodo/documentazione/"], ["Metodo", "/metodo/"], ["Come contribuire", "/metodo/documentazione/come-contribuire"],
    ], "italiano invariato");
    // Guida senza testo inglese (slug fittizio, fuori dalla rotta): cornice solo italiana.
    const page = manifest.pages.find((p) => p.slug === "glossario");
    const withDraft = { ...manifest, pages: [...manifest.pages, { ...page, slug: "guida-di-prova", title: "Guida di prova", path: "/metodo/documentazione/guida-di-prova" }] };
    const draftFrames = buildFrames({ catalog: { datasets: [] }, manifest: withDraft });
    assert.equal(draftFrames["/metodo/documentazione/guida-di-prova"].title, "Guida di prova");
    assert.equal(draftFrames["/en/methodology/documentation/guida-di-prova"], undefined);
    // Tutte le guide tradotte hanno la loro cornice inglese.
    for (const p of pagesEn) assert.ok(frames[p.path], `${p.slug}: cornice inglese mancante`);
  });

  it("le pagine inglesi non portano più alla documentazione italiana se la guida è tradotta", () => {
    const files = ["src/en/about.md", "src/en/community.md", "src/en/methodology/index.md"];
    for (const f of files) {
      for (const m of read(f).matchAll(/href="(\/metodo\/documentazione\/[^"]*)"/g)) {
        assert.equal(counterpartHref(m[1], "en"), null, `${f}: ${m[1]} ha una versione inglese`);
      }
    }
  });

  it("nessuna pagina inglese per le guide non tradotte", () => {
    for (const p of untranslated()) {
      assert.ok(!existsSync(join(ROOT, EN_DIR, `${p.slug}.md`)), p.slug);
    }
  });
});
