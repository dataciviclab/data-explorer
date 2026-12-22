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
import { renderDataCardPage } from "../src/import/pages/data-card.js";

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
  it("il build lo esegue: seo.mjs (ultimo passo di build:finish) chiama fixDist", () => {
    // U-06: write-sitemap.mjs è sostituito da seo.mjs, che corregge lang e viewport prima dell'inventario.
    const src = readFileSync(new URL("../scripts/seo.mjs", import.meta.url), "utf-8");
    assert.match(src, /import \{ fixDist, langForFile \} from "\.\/postbuild-html\.mjs"/);
    assert.match(src, /if \(fix\) fixDist\(dist\)/);
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf-8"));
    assert.match(pkg.scripts["build:finish"], /node scripts\/seo\.mjs$/);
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
    // G-ANAC livello 1: plotNames prima di plotGroups (comportamento in tests/a11y-behavior.test.mjs).
    assert.match(SHELL_SCRIPT, /function a11y\(\)\{labelTables\(main\);plotNames\(main\);plotGroups\(main\);headingLevels\(main\);/);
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
    // Dal blocco 2.2 di U-05 la pagina è il template condiviso IT/EN.
    const md = renderDataCardPage("it");
    const line = md.split(/\r?\n/).find((l) => l.includes('display(html`<p style="margin-top:-0.4rem;'));
    assert.ok(line, "riga di contesto");
    assert.doesNotMatch(line, /opacity/);
    assert.match(line, /color:var\(--theme-foreground-muted\)/);
  });
});

describe("contenitori scorrevoli e codice evidenziato (scrollable-region-focusable, color-contrast)", () => {
  const body = SHELL_SCRIPT.match(/function scrollRegions\(root\)\{[\s\S]*?\}\}\)\}/)[0];
  const UI = { scrollCode: "Blocco di codice scorrevole", scrollTable: "Tabella scorrevole" };
  const make = (tagName, scrollWidth, clientWidth, attrs = {}) => {
    const el = { tagName, scrollWidth, clientWidth, attrs: { ...attrs } };
    el.hasAttribute = (k) => k in el.attrs;
    el.getAttribute = (k) => (k in el.attrs ? el.attrs[k] : null);
    el.setAttribute = (k, v) => { el.attrs[k] = String(v); };
    el.removeAttribute = (k) => { delete el.attrs[k]; };
    Object.defineProperty(el, "tabIndex", { set: (v) => { el.attrs.tabindex = String(v); } });
    return el;
  };
  const runWith = (els) => new Function("qa", "UI", `${body}; return scrollRegions;`)((sel) => {
    if (sel === "pre") return els.filter((e) => e.tagName === "PRE");
    if (sel === ".tabella-scroll") return els.filter((e) => e.tagName !== "PRE");
    assert.equal(sel, "pre, .tabella-scroll");
    return els;
  }, UI);

  it("un blocco che scorre diventa raggiungibile da tastiera, con ruolo e nome", () => {
    const pre = make("PRE", 600, 340);
    const table = make("DIV", 520, 343);
    runWith([pre, table])(null);
    assert.deepEqual(pre.attrs, { "data-dcl-scroll": "trl", tabindex: "0", role: "region", "aria-label": UI.scrollCode });
    assert.deepEqual(table.attrs, { "data-dcl-scroll": "trl", tabindex: "0", role: "region", "aria-label": UI.scrollTable });
  });

  it("più blocchi dello stesso tipo: nomi numerati e distinti (landmark-unique, FU-L4-AXE-CODE)", () => {
    const pres = [make("PRE", 600, 340), make("PRE", 300, 340), make("PRE", 640, 340)];
    const table = make("DIV", 520, 343);
    runWith([...pres, table])(null);
    assert.equal(pres[0].attrs["aria-label"], `${UI.scrollCode} 1`);
    assert.deepEqual(pres[1].attrs, {});
    assert.equal(pres[2].attrs["aria-label"], `${UI.scrollCode} 3`);
    assert.equal(table.attrs["aria-label"], UI.scrollTable);
  });

  it("nessuna fermata di tabulazione se il contenuto entra (desktop) e ritorno allo stato iniziale", () => {
    const pre = make("PRE", 700, 700);
    const run = runWith([pre]);
    run(null);
    assert.deepEqual(pre.attrs, {});
    pre.clientWidth = 340;
    run(null);
    assert.equal(pre.attrs.tabindex, "0");
    pre.clientWidth = 700;
    run(null);
    assert.deepEqual(pre.attrs, {});
  });

  it("non tocca un tabindex dichiarato dalla pagina", () => {
    const pre = make("PRE", 600, 340, { tabindex: "-1" });
    runWith([pre])(null);
    assert.deepEqual(pre.attrs, { tabindex: "-1" });
  });

  it("conserva ruolo e nome dichiarati dalla pagina, anche quando toglie la fermata", () => {
    const table = make("DIV", 520, 343, { role: "group", "aria-labelledby": "t1" });
    const run = runWith([table]);
    run(null);
    assert.deepEqual(table.attrs, { role: "group", "aria-labelledby": "t1", tabindex: "0", "data-dcl-scroll": "t" });
    table.clientWidth = 600;
    run(null);
    assert.deepEqual(table.attrs, { role: "group", "aria-labelledby": "t1" });
  });

  it("la shell lo applica al caricamento, ai contenuti resi dopo, ai font e al ridimensionamento", () => {
    assert.match(SHELL_SCRIPT, /function a11y\(\)\{[^}]*scrollRegions\(main\)\}/);
    assert.match(SHELL_SCRIPT, /document\.fonts\.ready\.then\(function\(\)\{scrollRegions\(main\)\}\)/);
    assert.match(SHELL_SCRIPT, /window\.addEventListener\("resize",function\(\)\{clearTimeout\(rz\);rz=setTimeout\(function\(\)\{scrollRegions\(main\)\},150\)\}\)/);
  });

  it("codice nei blocchi scuri: la sintassi eredita il colore del blocco, leggibile in entrambi i temi", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    const tokens = readFileSync(new URL("../src/tokens.css", import.meta.url), "utf-8");
    const rule = css.match(/\.dcl-page :is\(\.dcl-prose pre:not\(\.dcl-preview\), \.dcl-code-block, \.dcl-md-preview\) \{([\s\S]*?)\}/);
    assert.ok(rule, "regola sui blocchi di codice");
    for (const name of ["keyword", "entity", "constant", "string", "variable", "comment", "entity-tag", "storage-modifier-import"]) {
      assert.match(rule[1], new RegExp(`--syntax-${name}: currentColor;`), name);
    }
    assert.doesNotMatch(rule[1], /#[0-9a-f]{3,8}\b/i);
    const lum = (hex) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
    const blocks = tokens.split(/\n(?=\S)/).filter((t) => t.includes("--dcl-code-bg"));
    assert.ok(blocks.length >= 2, "token del codice nei temi chiaro e scuro");
    for (const t of blocks) {
      const bg = t.match(/--dcl-code-bg:\s*(#[0-9A-Fa-f]{6})/)[1];
      const fg = t.match(/--dcl-code-fg:\s*(#[0-9A-Fa-f]{6})/)[1];
      assert.ok(ratio(fg, bg) >= 4.5, `${fg} su ${bg}: ${ratio(fg, bg).toFixed(2)}`);
    }
  });

  it("il blocco raggiunto con Tab mostra l'anello di focus della shell, anche fuori da .dcl-page", () => {
    const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
    assert.match(css, /\[data-dcl-scroll\]:focus-visible \{\s*outline: 2px solid var\(--dcl-accent, var\(--theme-foreground-focus\)\);\s*outline-offset: 2px;/);
  });
});

describe("verifiche manuali U-03: focus sotto l'header e spaziatura del testo (WCAG 2.4.11, 1.4.12)", () => {
  const css = () => readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8").replace(/\r\n/g, "\n");

  it("A3: lo scroll-padding deriva dall'altezza dell'header e prevale sulla regola di Framework", () => {
    const c = css();
    // Senza #observablehq-header nel selettore vince `:root:has(#observablehq-header)` (40px).
    assert.match(c, /:root:has\(#observablehq-header \.dcl-shell\) \{\s*scroll-padding-top: calc\(var\(--shell-header-height\) \+ 1rem\);/);
    assert.match(c, /--shell-header-height: calc\(var\(--shell-utility-height\) \+ var\(--shell-mainbar-height\) \+ 2px\);/);
    assert.match(c, /\.dcl-utility-inner \{\s*height: var\(--shell-utility-height, 2\.5rem\);/);
    assert.match(c, /\.dcl-mainbar-inner \{\s*height: var\(--shell-mainbar-height, 4rem\);/);
    const r06 = c.slice(c.indexOf("R-06: target ≥ 44×44 px"));
    assert.match(r06, /:root:has\(\.dcl-shell\) \{\s*--shell-utility-height: 2\.75rem;\s*\}/);
    assert.doesNotMatch(c, /scroll-padding-top: 7rem/);
    // Regressione: le ancore delle sezioni sommavano 7.5rem allo scroll-padding (242px invece di 160px).
    assert.doesNotMatch(c, /scroll-margin-top: 7\.5rem/);
    assert.equal((c.match(/scroll-margin-top: 2\.5rem;/g) || []).length, 3);
  });

  it("C3: descrizioni delle schede e fonti degli indicatori senza troncamento", () => {
    const c = css();
    const desc = c.match(/\n\.dcl-page \.dcl-card-desc \{[^}]*\}/)[0];
    assert.doesNotMatch(desc, /line-clamp|overflow: hidden/);
    assert.doesNotMatch(c, /\.dcl-card-desc\.is-2 \{/);
    const src = c.match(/\n\.dcl-kpi-src span \{[^}]*\}/)[0];
    assert.doesNotMatch(src, /nowrap|ellipsis|overflow: hidden/);
    assert.match(src, /overflow-wrap: anywhere;/);
  });
});
