#!/usr/bin/env node
/**
 * copy-fonts.mjs — copia i font self-hosted nell'output del build.
 *
 * Perché non basta `@font-face` in `style.css`: quel CSS passa da Vite, che non
 * ha un loader per `.woff2` e fa fallire il build («No loader is configured for
 * ".woff2" files»). E i file sotto `src/` vengono copiati solo se il build li
 * visita: un `url("/fonts/…")` in un `<style>` non li rende visitabili.
 *
 * Quindi: la regola `@font-face` sta nell'`head` generato (una stringa, non un
 * file CSS) e i file si copiano qui, in modo esplicito e verificabile.
 *
 * Uso: `node scripts/copy-fonts.mjs` (ultimo passo di `npm run build`).
 */
import { copyFileSync, mkdirSync, readdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const FONTS = join(ROOT, "src", "fonts");
const OUT_FONTS = join(ROOT, "dist", "observable", "fonts");
// Nota: le favicon NON si copiano qui. Sono referenziate dall'head, quindi
// Observable le visita e le emette in `_file/` con hash (verificato: link
// riscritti in `_file/favicon.<hash>.svg`). I font invece non sono referenziati
// da nessuna pagina, e senza questa copia non arriverebbero in output.

if (!existsSync(FONTS)) {
  // Nessun font da copiare non è un errore: il sito resta sui font di sistema.
  console.log("copy-fonts: src/fonts assente, niente da copiare");
  process.exit(0);
}

const files = readdirSync(FONTS).filter((name) => name.endsWith(".woff2"));
// Favicon: referenziate dall'head, ma con un path che Observable non riscrive
// (l'inject gira dopo il build), quindi si copiano qui.
const ICONS = ["favicon.svg", "favicon-dark.svg"];
if (!files.length) {
  console.log("copy-fonts: nessun .woff2 in src/fonts");
  process.exit(0);
}

mkdirSync(OUT_FONTS, { recursive: true });
let bytes = 0;
for (const name of files) {
  copyFileSync(join(FONTS, name), join(OUT_FONTS, name));
  bytes += (await import("node:fs")).statSync(join(FONTS, name)).size;
}
const icone = ICONS.filter((name) => existsSync(join(ROOT, "src", name)));
for (const name of icone) copyFileSync(join(ROOT, "src", name), join(ROOT, "dist", "observable", name));
console.log(
  `copy-fonts: ${files.length} font (${(bytes / 1024).toFixed(0)} KB), ${icone.length} favicon → dist/observable`
);
