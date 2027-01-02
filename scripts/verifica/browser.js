// Helper condiviso per gli script di verifica Playwright.
// - Risolve il browser: CHROME_PATH, cache locale di Playwright, altrimenti
//   quello installato con `npx playwright install`
// - BASE_URL configurabile (env, default preview locale)
// Uso:
//   import { launchPage } from "./browser.js";
//   const page = await launchPage();
import { existsSync, statSync } from "node:fs";
import { chromium } from "playwright";

const DEFAULT_CHROME = "/home/gabry/.cache/ms-playwright/chromium-1178/chrome-linux/chrome";

export const BASE_URL = process.env.BASE_URL || "http://localhost:8788";

export function chromePath() {
  return process.env.CHROME_PATH || (existsSync(DEFAULT_CHROME) ? DEFAULT_CHROME : undefined);
}

// Chrome installato sul computer, se Playwright non ha un browser suo.
const DI_SISTEMA = [
  ...["PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"].filter((v) => process.env[v]).map((v) => `${process.env[v]}/Google/Chrome/Application/chrome.exe`),
  "/opt/google/chrome/chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
];

/** Il file c'è? Un errore diverso da «non esiste», come un permesso negato, si propaga. */
function presente(file) {
  try {
    return statSync(file).isFile();
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return false;
    throw e;
  }
}

/**
 * Avvia il browser, o restituisce `null` solo se sul computer non ce n'è uno.
 * Un avvio fallito, un timeout, un permesso negato o un `CHROME_PATH` errato sono
 * errori: chi chiama non deve scambiarli per un browser assente.
 */
export async function avviaSePresente({ lancia = (o) => chromium.launch(o), scelto = chromePath(), cerca = () => DI_SISTEMA.find(presente), timeout = 30000 } = {}) {
  if (scelto) return lancia({ executablePath: scelto, timeout });
  try {
    return await lancia({ timeout });
  } catch (e) {
    if (!/Executable doesn't exist at/.test(e.message)) throw e;
  }
  const trovato = cerca();
  return trovato ? lancia({ executablePath: trovato, timeout }) : null;
}

export async function launchPage(options = {}) {
  const browser = await chromium.launch({ executablePath: chromePath() });
  const page = await browser.newPage(options);
  return { browser, page };
}

export async function goto(page, path = "/dataset/entrate-stato", timeout = 60000) {
  await page.goto(BASE_URL + path, { waitUntil: "networkidle", timeout });
  await page.waitForTimeout(2500);
}
