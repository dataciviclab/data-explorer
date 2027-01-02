/**
 * blocks-contrast.test.mjs — contrasto della seconda serie nei grafici a linee
 * delle schede («Media UE»). WCAG 1.4.11: almeno 3:1 sullo sfondo, nei due temi
 * e nelle due lingue, sia per la linea sia per il suo segno in legenda.
 * I colori si leggono dall'HTML disegnato e si risolvono con src/tokens.css.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { BLOCKS, render } from "./blocks-dom-parity.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const css = readFileSync(resolve(ROOT, "src/tokens.css"), "utf-8");

/** Token `--dcl-*` di un tema, dal blocco con quel selettore. */
function tokens(theme) {
  const block = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, selector, body]) =>
    selector.includes(`[data-theme="${theme}"]`) && body.includes("--dcl-canvas:"));
  assert.ok(block, `tema ${theme} in tokens.css`);
  return Object.fromEntries([...block[2].matchAll(/(--dcl-[\w-]+):\s*(#[0-9A-Fa-f]{6})\b/g)].map(([, k, v]) => [k, v]));
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const over = (fg, bg, alpha) => fg.map((c, i) => c * alpha + bg[i] * (1 - alpha));
const luminance = (c) => {
  const [r, g, b] = c.map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

/** Colore esadecimale, diretto o dal token `--dcl-*` citato per primo. */
function resolveColor(value, theme) {
  if (/^#[0-9a-f]{6}$/i.test(value)) return rgb(value);
  const name = value.match(/^var\((--dcl-[\w-]+)/)?.[1];
  assert.ok(theme[name], `colore non risolto: ${value}`);
  return rgb(theme[name]);
}

describe("seconda serie: contrasto di linea e legenda (WCAG 1.4.11)", () => {
  // Nomi lunghi: a fine linea non entrano e la legenda sta sopra il grafico.
  const block = { ...BLOCKS.find((b) => b.type === "series" && b.secondary_label), y_label: "Furti denunciati ogni 100.000 abitanti", y_label_en: undefined };
  for (const locale of ["it", "en"]) {
    for (const name of ["light", "dark"]) {
      it(`${locale}, ${name}`, async () => {
        const html = (await render(ROOT, locale === "en" ? { locale } : {}, [block]))["anno:null"];
        const { document } = new JSDOM(html).window;
        const line = document.querySelector("svg [stroke-dasharray]");
        const mark = document.querySelector('.dcl-chart-key span[style*="dashed"]');
        assert.ok(line && mark, "linea tratteggiata e segno in legenda");
        const theme = tokens(name);
        const stroke = resolveColor(line.getAttribute("stroke"), theme);
        const legend = resolveColor(mark.getAttribute("style").match(/dashed (.+?);?$/)[1], theme);
        const alpha = Number(mark.parentElement.style.opacity || 1);
        for (const surface of ["--dcl-canvas", "--dcl-surface"]) {
          const bg = rgb(theme[surface]);
          const measured = { linea: contrast(stroke, bg), legenda: contrast(over(legend, bg, alpha), bg) };
          for (const [what, ratio] of Object.entries(measured)) {
            assert.ok(ratio >= 3, `${what} su ${surface}: ${ratio.toFixed(2)}:1`);
          }
        }
      });
    }
  }
});
