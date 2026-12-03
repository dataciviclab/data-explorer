// Test della shell unica (U-03): markup puro, nessun build.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  DEFAULT_THEME,
  LAB_MENU,
  NAV,
  SEARCH,
  SEARCH_BRIDGE_SCRIPT,
  SHELL_PATHS,
  THEME_SCRIPT,
  escapeHtml,
  frameworkDefaultFooter,
  isShellPath,
  normalizeShellPath,
  renderLangSwitch,
  renderShellFooter,
  renderShellHeader,
  renderThemeToggle,
} from "../scripts/shell.mjs";

describe("path della shell", () => {
  it("la homepage vale sia '/' sia '/index'", () => {
    assert.equal(normalizeShellPath("/index"), "/");
    assert.equal(normalizeShellPath("/"), "/");
    assert.equal(normalizeShellPath("/metodo/index"), "/metodo/");
  });
  it("R-07: per ora la shell è attiva solo sulla homepage", () => {
    assert.deepEqual(SHELL_PATHS, ["/"]);
    assert.ok(isShellPath("/index"));
    assert.ok(!isShellPath("/dataset/rifiuti-urbani"));
  });
});

describe("renderShellHeader()", () => {
  const html = renderShellHeader({ path: "/", symbol: "<svg></svg>" });

  it("lo skip link è il primo elemento interattivo e punta al main", () => {
    const first = html.match(/<(a|button|summary)\b[^>]*>/)[0];
    assert.match(first, /class="dcl-skip"/);
    assert.match(first, /href="#observablehq-main"/);
  });
  it("ha la navigazione principale e quella mobile etichettate", () => {
    assert.match(html, /<nav class="dcl-nav" aria-label="Navigazione principale">/);
    assert.match(html, /<nav class="dcl-menu-panel" aria-label="Navigazione mobile">/);
    for (const { label } of [...NAV, ...LAB_MENU]) assert.ok(html.includes(`>${label}</a>`), label);
    assert.match(html, /<summary class="dcl-nav-link">Il Lab<\/summary>/);
  });
  it("due livelli come nel prototipo: barra di servizio e barra principale", () => {
    assert.ok(html.indexOf('class="dcl-utility"') < html.indexOf('class="dcl-bar"'));
    assert.match(html, /class="dcl-cta" href="https:\/\/github.com\/orgs\/dataciviclab\/discussions\/new\?category=Domanda" rel="noopener">Proponi una domanda/);
  });
  it("'Il Lab' risulta attivo sulle sue sottopagine", () => {
    assert.match(renderShellHeader({ path: "/chi-siamo" }), /<summary class="dcl-nav-link" data-active="true">Il Lab/);
  });
  it("segna la pagina corrente con aria-current", () => {
    const progetti = renderShellHeader({ path: "/progetti/index" });
    assert.match(progetti, /href="\/progetti\/" aria-current="page"/);
    assert.ok(!html.includes('aria-current="page"'));
  });
  it("il menu mobile è un <details>, quindi funziona senza JavaScript", () => {
    assert.match(html, /<details class="dcl-menu"><summary class="dcl-menu-toggle">Menu<\/summary>/);
  });
  it("il simbolo è decorativo: il nome accessibile sta sul link", () => {
    assert.match(html, /aria-label="DataCivicLab, homepage"><span class="dcl-mark" aria-hidden="true">/);
  });
  it("nessun colore scritto nel markup", () => {
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(|style="/i.test(renderShellHeader({ path: "/" })));
    assert.ok(!/#[0-9a-f]{3,8}\b|rgb\(|style="/i.test(renderShellFooter()));
  });
});

describe("ricerca globale (R-08)", () => {
  const html = renderShellHeader({ path: "/" });
  it("il punto d'ingresso sta nella barra di servizio, prima della lingua", () => {
    const u = html.indexOf('class="dcl-utility"');
    assert.ok(u < html.indexOf('class="dcl-search"') && html.indexOf('class="dcl-search"') < html.indexOf('class="dcl-lang"'));
    assert.match(html, /<a class="dcl-search" href="\/#tutti-i-dataset" data-dcl-search="bridge">/);
  });
  it("ponte temporaneo verso la ricerca esistente, finché U-07 non c'è", () => {
    assert.equal(SEARCH.mode, "bridge");
    assert.ok(html.includes(SEARCH_BRIDGE_SCRIPT));
  });
  it("l'icona è decorativa, il nome è il testo", () => {
    assert.match(html, /<svg class="dcl-search-icon"[^>]*aria-hidden="true"/);
    assert.match(html, /<span>Ricerca globale<\/span>/);
  });
});

describe("renderLangSwitch()", () => {
  it("senza pagina inglese, EN non è un link rotto", () => {
    const html = renderLangSwitch({ lang: "it" });
    assert.match(html, /role="group" aria-label="Lingua"/);
    assert.match(html, /aria-current="true" lang="it"/);
    assert.ok(!/<a\b/.test(html));
  });
  it("con l'alternativa, EN diventa un link con hreflang", () => {
    const html = renderLangSwitch({ lang: "it", alternates: { en: "/en/" } });
    assert.match(html, /<a class="dcl-lang-item" href="\/en\/" hreflang="en" lang="en"/);
  });
});

describe("tema", () => {
  it("tre scelte con aria-pressed", () => {
    const html = renderThemeToggle();
    for (const id of ["system", "light", "dark"]) assert.match(html, new RegExp(`data-theme-choice="${id}" aria-pressed="false"`));
  });
  it("primo accesso: Sistema come nel prototipo (divergenza da R-05 dichiarata)", () => {
    assert.equal(DEFAULT_THEME, "system");
    assert.match(THEME_SCRIPT, /if\(v!=="light"&&v!=="dark"&&v!=="system"\)v="system"/);
  });
});

describe("renderShellFooter()", () => {
  const html = renderShellFooter();
  it("ha 'Torna su' verso il contenuto", () => {
    assert.match(html, /<a class="dcl-backtop" href="#observablehq-main">Torna su<\/a>/);
  });
  it("i link esterni hanno rel=noopener", () => {
    for (const m of html.matchAll(/<a href="(https?:[^"]+)"([^>]*)>/g)) assert.match(m[2], /rel="noopener"/, m[1]);
  });
  it("D-065: nessuna firma automatica nei contenuti pubblicati", () => {
    assert.ok(!/claude|generated by|co-authored/i.test(html + renderShellHeader({ path: "/" })));
  });
});

describe("helper", () => {
  it("escapeHtml", () => {
    assert.equal(escapeHtml(`<a href="x">'&`), "&lt;a href=&quot;x&quot;&gt;&#39;&amp;");
  });
  it("il footer di Framework replicato per le altre pagine", () => {
    const html = frameworkDefaultFooter(new Date(2026, 11, 3, 9, 5, 7));
    assert.equal(html, 'Built with <a href="https://observablehq.com/" target="_blank">Observable</a> on <a title="2026-12-03T09:05:07">Dec 3, 2026</a>.');
  });
});

describe("shell.css", () => {
  const css = readFileSync(new URL("../src/shell.css", import.meta.url), "utf-8");
  it("nessun colore hardcoded: solo token con fallback su variabili", () => {
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i.test(body));
  });
  it("target da 44px e movimento ridotto rispettato", () => {
    assert.match(css, /min-height: 44px/);
    assert.match(css, /prefers-reduced-motion: no-preference/);
  });
});
