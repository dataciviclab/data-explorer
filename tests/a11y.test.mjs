/**
 * Regressioni di accessibilità (R-06) emerse dalla scansione axe del gate D-H.
 * Ogni test corrisponde a una regola axe: html-has-lang, meta-viewport,
 * nested-interactive, label-content-name-mismatch, label e region.
 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fixDist, fixDocument, withLang, zoomableViewport } from "../scripts/postbuild-html.mjs";
import { SHELL_SCRIPT, renderShellFooter } from "../scripts/shell.mjs";
import { mapSvg } from "../src/import/home.js";

const OF_HEAD = '<!DOCTYPE html>\n<html>\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">\n';

describe("documento: lingua e zoom (html-has-lang, meta-viewport)", () => {
  it("aggiunge lang=\"it\" all'<html> di Framework", () => {
    assert.match(withLang(OF_HEAD), /<html lang="it">/);
  });
  it("non sovrascrive una lingua già dichiarata", () => {
    assert.equal(withLang('<html lang="en" class="x">'), '<html lang="en" class="x">');
  });
  it("toglie maximum-scale e user-scalable=no, conserva il resto", () => {
    const out = zoomableViewport('<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">');
    assert.equal(out, '<meta name="viewport" content="width=device-width, initial-scale=1">');
  });
  it("è idempotente", () => {
    const once = fixDocument(OF_HEAD);
    assert.equal(fixDocument(once), once);
    assert.doesNotMatch(once, /maximum-scale/);
  });
  it("corregge tutti gli HTML del build, escluse le cartelle interne di Framework", () => {
    const dist = mkdtempSync(join(tmpdir(), "dcl-a11y-"));
    try {
      mkdirSync(join(dist, "progetti"));
      mkdirSync(join(dist, "_npm"));
      writeFileSync(join(dist, "index.html"), OF_HEAD);
      writeFileSync(join(dist, "progetti", "index.html"), OF_HEAD);
      writeFileSync(join(dist, "_npm", "x.html"), OF_HEAD);
      assert.deepEqual(fixDist(dist), { files: 2, changed: 2 });
      assert.match(readFileSync(join(dist, "progetti", "index.html"), "utf-8"), /<html lang="it">/);
      assert.equal(readFileSync(join(dist, "_npm", "x.html"), "utf-8"), OF_HEAD);
      assert.deepEqual(fixDist(dist), { files: 2, changed: 0 });
    } finally {
      rmSync(dist, { recursive: true, force: true });
    }
  });
  it("il build lo esegue: write-sitemap.mjs chiama fixDist", () => {
    const src = readFileSync(new URL("../scripts/write-sitemap.mjs", import.meta.url), "utf-8");
    assert.match(src, /import \{ fixDist \} from "\.\/postbuild-html\.mjs"/);
    assert.match(src, /fixDist\(DIST\)/);
  });
});

describe("mappa della homepage (nested-interactive)", () => {
  const geo = {
    features: [
      { properties: { code: "12", name: "Lazio", nuts2: "ITI4", macro_it: "Centro" }, geometry: { coordinates: [[[12, 42], [13, 42], [13, 41], [12, 42]]] } },
    ],
  };
  const catalog = { datasets: [{ published: true, source: "ISTAT" }] };
  it("il contenitore è un gruppo etichettato, non un'immagine", () => {
    const svg = mapSvg(geo, catalog);
    assert.match(svg, /^<svg [^>]*role="group" aria-label="[^"]+"/);
    assert.doesNotMatch(svg, /role="img"/);
  });
  it("le regioni restano focalizzabili e con nome accessibile", () => {
    assert.match(mapSvg(geo, catalog), /<path class="dcl-map-region"[^>]*tabindex="0" role="button"[^>]*aria-label="Lazio \(ITI4, Centro\)"/);
  });
});

describe("shell (label-content-name-mismatch, label, region)", () => {
  it("«Torna su»: il nome accessibile contiene il testo visibile", () => {
    const html = renderShellFooter({ path: "/" });
    const m = html.match(/class="dcl-foot-top"[^>]*aria-label="([^"]+)"><span>([^<]+)<\/span>/);
    assert.ok(m, "pulsante Torna su");
    assert.ok(m[1].toLowerCase().startsWith(m[2].toLowerCase()), `${m[1]} / ${m[2]}`);
  });
  it("le caselle di Inputs.table ricevono un nome accessibile", () => {
    assert.match(SHELL_SCRIPT, /function labelTables\(root\)/);
    assert.match(SHELL_SCRIPT, /"rowsAll":"Seleziona tutte le righe"/);
    assert.match(SHELL_SCRIPT, /"rowOne":"Seleziona la riga"/);
    assert.match(SHELL_SCRIPT, /function a11y\(\)\{labelTables\(main\);/);
    assert.match(SHELL_SCRIPT, /new MutationObserver\(function\(\)\{/);
  });
  it("la fascia della cornice è una regione con nome", () => {
    assert.match(SHELL_SCRIPT, /band\.setAttribute\("role","region"\)/);
    assert.match(SHELL_SCRIPT, /band\.setAttribute\("aria-label"/);
  });
  it("lo script della shell è JavaScript valido", () => {
    assert.doesNotThrow(() => new Function(SHELL_SCRIPT.replace(/^<script>/, "").replace(/<\/script>$/, "")));
  });
});

describe("residui R-06 sulla build combinata U-01/U-03", () => {
  const geo = {
    features: ["12", "13"].map((code) => ({ properties: { code, name: `R${code}`, nuts2: "IT", macro_it: "Centro" }, geometry: { coordinates: [[[12, 42], [13, 42], [13, 41], [12, 42]]] } })),
  };
  const catalog = { datasets: [{ published: true, source: "ISTAT" }] };

  /** DOM minimo per renderMap: abbastanza per click, tastiera e attributi. */
  function fakeMap() {
    const regions = geo.features.map((f) => {
      const attrs = { "aria-pressed": "false" };
      const handlers = {};
      return {
        dataset: { code: f.properties.code },
        classList: { toggle() {} },
        setAttribute: (k, v) => { attrs[k] = v; },
        getAttribute: (k) => attrs[k],
        addEventListener: (type, fn) => { handlers[type] = fn; },
        fire: (type, e = {}) => handlers[type]({ preventDefault() {}, ...e }),
      };
    });
    const target = {
      innerHTML: "",
      parentElement: { querySelector: () => null },
      querySelectorAll: () => regions,
    };
    return { target, regions };
  }

  it("mappa: la regione fissata espone aria-pressed, che segue il fissaggio", async () => {
    const { renderMap } = await import("../src/import/home.js");
    const { target, regions } = fakeMap();
    renderMap(target, geo, catalog);
    assert.match(target.innerHTML, /role="button" aria-pressed="false"/);
    regions[0].fire("click");
    assert.deepEqual(regions.map((r) => r.getAttribute("aria-pressed")), ["true", "false"]);
    regions[0].fire("blur");
    assert.equal(regions[0].getAttribute("aria-pressed"), "true", "lo stato resta quando il focus esce");
    regions[1].fire("keydown", { key: "Enter" });
    assert.deepEqual(regions.map((r) => r.getAttribute("aria-pressed")), ["false", "true"]);
    regions[1].fire("keydown", { key: " " });
    assert.deepEqual(regions.map((r) => r.getAttribute("aria-pressed")), ["false", "false"]);
  });

  it("contrasto: il colore del pulsante a blocco prevale sulla regola dei link della shell", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    assert.match(css, /\.dcl-page \.dcl-btn-block,\s*\.dcl-page a\.dcl-btn-block\[href\] \{[^}]*color: var\(--dcl-accent-on/);
    assert.match(css, /\.dcl-page a\.dcl-btn-block\.is-secondary\[href\] \{[^}]*color: var\(--dcl-ink/);
  });

  it("link nel testo dei contenuti incorniciati: sottolineati", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    assert.match(css, /\.dcl-frame-main :is\(p, li, td, dd, figcaption\) > a\[href\]:not\(\[class\]\)[^{]*\{\s*text-decoration: underline;/);
  });

  it("nessun aside complementare annidato nel main delle pagine istituzionali e dei progetti", () => {
    const files = ["../src/chi-siamo.md", "../src/collaborazioni.md", "../src/community.md", "../src/metodo/index.md",
      "../src/metodo/documentazione/index.md", "../src/data/_projects.py", "../scripts/build_docs.mjs"];
    for (const f of files) {
      const text = readFileSync(new URL(f, import.meta.url), "utf-8");
      assert.doesNotMatch(text, /<aside class="dcl-inst-aside"/, f);
      assert.match(text, /<div class="dcl-inst-aside">/, f);
    }
  });

  it("grafici Plot e livelli dei titoli: la shell corregge ARIA e gerarchia, anche sui contenuti caricati dopo", () => {
    assert.match(SHELL_SCRIPT, /function plotGroups\(root\)\{qa\("svg g\[aria-label\]:not\(\[role\]\)",root\)/);
    assert.match(SHELL_SCRIPT, /function headingLevels\(root\)/);
    assert.match(SHELL_SCRIPT, /function a11y\(\)\{labelTables\(main\);plotGroups\(main\);headingLevels\(main\)\}/);
  });

  it("livelli dei titoli: nessun salto, aria-level solo dove serve e reversibile", () => {
    const body = SHELL_SCRIPT.match(/function headingLevels\(root\)\{[\s\S]*?\}\);\}/)[0];
    const make = (tag) => {
      const attrs = {};
      return { tagName: tag, setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; }, attrs };
    };
    const hs = [make("H3"), make("H3"), make("H2"), make("H3"), make("H5")];
    const qa = (sel) => (sel === "[data-dcl-level]" ? hs.filter((h) => "data-dcl-level" in h.attrs) : hs);
    const run = new Function("qa", `${body}; return headingLevels;`)(qa);
    run(null);
    assert.deepEqual(hs.map((h) => h.attrs["aria-level"]), ["2", "2", undefined, undefined, "4"]);
    hs.splice(0, 2);
    run(null);
    assert.deepEqual(hs.map((h) => h.attrs["aria-level"]), [undefined, undefined, "4"]);
  });
});

describe("scheda dataset: riga di contesto (color-contrast)", () => {
  it("niente opacity sul paragrafo: il link al tema conserva il colore pieno", () => {
    const md = readFileSync(new URL("../src/schede/[slug].md", import.meta.url), "utf-8");
    const line = md.split(/\r?\n/).find((l) => l.includes('display(html`<p style="margin-top:-0.4rem;'));
    assert.ok(line, "riga di contesto");
    assert.doesNotMatch(line, /opacity/);
    assert.match(line, /color:var\(--theme-foreground-muted\)/);
  });
});
