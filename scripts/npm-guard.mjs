/**
 * npm-guard.mjs — guardia di rete del build da snapshot (R-11, U-02).
 *
 * Si carica prima di Observable Framework (`node --import ./scripts/npm-guard.mjs
 * …/observable.js build`) e avvolge `fetch`, l'unico canale con cui Framework
 * 1.13.4 risolve e scarica gli import `npm:`:
 *
 * - **registro npm** (`registry.npmjs.org`): vietato. Una richiesta al registro è
 *   una risoluzione flottante (intervallo o dist-tag come `@latest`) anche
 *   quando restituisce per caso la versione bloccata;
 * - **jsDelivr** (`cdn.jsdelivr.net/npm/<nome>@<versione>/…`): ammesso solo per
 *   la versione esatta di `npm-pins.json`; il contenuto scaricato deve avere lo
 *   sha256 registrato in `integrity` (byte del CDN, prima delle riscritture di
 *   Framework);
 * - **qualunque altro host**: vietato (la telemetria del CLI di Framework è
 *   spenta con `OBSERVABLE_TELEMETRY_DISABLE`).
 *
 * Una violazione fa fallire la richiesta e, comunque vada il resto del build,
 * l'uscita del processo (codice 1): niente ripieghi silenziosi anche se
 * Framework intercetta l'errore.
 *
 * `DCL_NPM_GUARD=record` (solo `npm-pins.mjs record`, manutenzione esplicita):
 * nessun divieto, si registrano versioni e sha256 dei download in
 * `DCL_NPM_GUARD_LOG`.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VERSION = /^\d+\.\d+\.\d+([-+][0-9A-Za-z.+-]+)?$/;

/** `@scope/nome@1.2.3/percorso` → { name, version, path }; null se non è una versione esatta. */
export function parseCdnSpec(spec) {
  const match = /^((?:@[^/@]+\/)?[^/@]+)@([^/]+)(\/.*)?$/.exec(spec);
  if (!match || !VERSION.test(match[2])) return null;
  return { name: match[1], version: match[2], path: match[3] ?? "" };
}

/**
 * Decide una richiesta del build. Ritorna { allow, spec?, reason? }.
 * `pins`: nome → versione esatta.
 */
export function decide(url, pins) {
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    return { allow: false, reason: `R-11: richiesta non valida ${url}` };
  }
  if (parsed.hostname === "registry.npmjs.org") {
    return { allow: false, reason: `R-11: risoluzione dal registro npm vietata nel build (${parsed.pathname.slice(1)})` };
  }
  if (parsed.hostname === "cdn.jsdelivr.net" && parsed.pathname.startsWith("/npm/")) {
    const spec = decodeURIComponent(parsed.pathname.slice("/npm/".length));
    const cdn = parseCdnSpec(spec);
    if (!cdn) return { allow: false, reason: `R-11: download senza versione esatta (${spec})` };
    if (pins[cdn.name] !== cdn.version) {
      return { allow: false, reason: `R-11: ${cdn.name}@${cdn.version} non è la versione bloccata (${pins[cdn.name] ?? "nessun pin"})` };
    }
    return { allow: true, spec };
  }
  return { allow: false, reason: `R-11: host non ammesso nel build (${parsed.hostname})` };
}

export const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

/** Verifica dei byte scaricati contro `integrity` (spec → sha256). */
export function checkIntegrity(spec, bytes, integrity) {
  const expected = integrity[spec];
  if (!expected) return `R-11: ${spec} senza sha256 registrato in npm-pins.json`;
  const actual = sha256(bytes);
  return actual === expected ? null : `R-11: ${spec} scaricato con sha256 ${actual.slice(0, 12)}…, atteso ${expected.slice(0, 12)}…`;
}

/** Avvolge `fetch` secondo la modalità; ritorna lo stato (violazioni o registrazioni). */
export function installGuard({ mode = "enforce", pinsFile = join(ROOT, "npm-pins.json"), realFetch = globalThis.fetch } = {}) {
  const state = { violations: [], recorded: {} };
  const doc = mode === "record" ? { packages: {}, integrity: {} } : JSON.parse(readFileSync(pinsFile, "utf-8"));
  const pins = doc.packages ?? {};
  const integrity = doc.integrity ?? {};
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.url ?? String(input);
    if (mode === "record") {
      const response = await realFetch(input, init);
      const parsed = new URL(url);
      if (parsed.hostname === "cdn.jsdelivr.net" && response.ok) {
        const bytes = Buffer.from(await response.arrayBuffer());
        state.recorded[decodeURIComponent(parsed.pathname.slice("/npm/".length))] = sha256(bytes);
        return new Response(bytes, { status: response.status, headers: response.headers });
      }
      return response;
    }
    const verdict = decide(url, pins);
    if (!verdict.allow) {
      state.violations.push(verdict.reason);
      throw new Error(verdict.reason);
    }
    const response = await realFetch(input, init);
    if (!response.ok) return response;
    const bytes = Buffer.from(await response.arrayBuffer());
    const problem = checkIntegrity(verdict.spec, bytes, integrity);
    if (problem) {
      state.violations.push(problem);
      throw new Error(problem);
    }
    return new Response(bytes, { status: response.status, headers: response.headers });
  };
  return state;
}

// Caricata con --import: attiva la guardia sul processo di Framework.
if (!process.env.DCL_NPM_GUARD_TEST) {
  // Telemetria del CLI di Framework (events.observablehq.com) spenta nel build:
  // l'unico traffico ammesso è il download delle versioni bloccate.
  process.env.OBSERVABLE_TELEMETRY_DISABLE = "true";
  const mode = process.env.DCL_NPM_GUARD === "record" ? "record" : "enforce";
  const state = installGuard({ mode });
  process.on("exit", () => {
    if (mode === "record") {
      const log = process.env.DCL_NPM_GUARD_LOG;
      if (log) writeFileSync(log, `${JSON.stringify(state.recorded, null, 1)}\n`, "utf-8");
      return;
    }
    if (state.violations.length) {
      const inActions = process.env.GITHUB_ACTIONS === "true";
      for (const message of [...new Set(state.violations)]) console.error(inActions ? `::error::${message}` : `✗ ${message}`);
      console.error("Build fermato: import npm non bloccati (R-11). Vedi docs/snapshots.md, «Versioni npm bloccate».");
      process.exitCode = 1;
    }
  });
}
