/**
 * require-client-name.mjs — identità obbligatoria per chi legge GCS (U-02).
 *
 * Accordo con Gabri (platform-prototype#4): ogni percorso, in CI e in locale,
 * che può leggere dati GCS deve avere `DCL_CLIENT_NAME` valido. Senza,
 * lab-connectors userebbe `dcl-unknown/0`, lo User-Agent che ha reso
 * l'incidente del 06/12 non attribuibile. Qui non c'è ripiego: si esce con 1.
 *
 *   DCL_CLIENT_NAME=dcl-<chi>/<run> npm run cards
 */

import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CLIENT_NAME = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,80}$/;

export function clientNameError(value) {
  const name = String(value ?? "").trim();
  if (!name) return "DCL_CLIENT_NAME assente";
  if (!CLIENT_NAME.test(name)) return `DCL_CLIENT_NAME non valido: ${JSON.stringify(name)}`;
  if (name.startsWith("dcl-unknown")) return "DCL_CLIENT_NAME non può essere dcl-unknown";
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const error = clientNameError(process.env.DCL_CLIENT_NAME);
  if (error) {
    console.error(`✗ ${error}: questo comando può leggere dati GCS e deve essere attribuibile nei log.`);
    console.error("  Esempio: DCL_CLIENT_NAME=dcl-locale-<nome>/1 npm run …");
    process.exit(1);
  }
}
