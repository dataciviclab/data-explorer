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
const SRC = join(ROOT, "src", "fonts");
const OUT = join(ROOT, "dist", "observable", "fonts");

if (!existsSync(SRC)) {
  // Nessun font da copiare non è un errore: il sito resta sui font di sistema.
  console.log("copy-fonts: src/fonts assente, niente da copiare");
  process.exit(0);
}

const files = readdirSync(SRC).filter((name) => name.endsWith(".woff2"));
if (!files.length) {
  console.log("copy-fonts: nessun .woff2 in src/fonts");
  process.exit(0);
}

mkdirSync(OUT, { recursive: true });
let bytes = 0;
for (const name of files) {
  copyFileSync(join(SRC, name), join(OUT, name));
  bytes += (await import("node:fs")).statSync(join(SRC, name)).size;
}
console.log(`copy-fonts: ${files.length} file, ${(bytes / 1024).toFixed(0)} KB → dist/observable/fonts`);
