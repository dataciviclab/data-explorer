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
    assert.match(SHELL_SCRIPT, /new MutationObserver\(function\(\)\{labelTables\(main\)\}\)/);
  });
  it("la fascia della cornice è una regione con nome", () => {
    assert.match(SHELL_SCRIPT, /band\.setAttribute\("role","region"\)/);
    assert.match(SHELL_SCRIPT, /band\.setAttribute\("aria-label"/);
  });
  it("lo script della shell è JavaScript valido", () => {
    assert.doesNotThrow(() => new Function(SHELL_SCRIPT.replace(/^<script>/, "").replace(/<\/script>$/, "")));
  });
});
