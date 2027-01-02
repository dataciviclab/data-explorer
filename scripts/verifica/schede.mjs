#!/usr/bin/env node
/**
 * schede.mjs — controlli nel browser delle pagine dei dataset, IT e EN, sul sito
 * già costruito. Nessuna configurazione per singolo dataset: gli slug attesi
 * vengono dalla tabella delle rotte (`MIGRATED` in routes.js), mai dai file
 * trovati nel build, e i valori attesi dai dati delle schede (`cards.json`).
 * Una pagina attesa che manca, o una variante non eseguita, è un controllo non
 * completato: nessuna pagina si salta in silenzio.
 *
 *   npm run verify:datasets -- [--dataset a,b] [--lingua it|en] [--dist DIR]
 *                              [--out DIR] [--parallelo N] [--senza-schermate]
 *
 * Senza `--dataset`: tutte le pagine unificate (`/catalogo/<slug>`). Uno slug
 * indicato che ha ancora solo la scheda (`/schede/<slug>`) riceve un controllo
 * ridotto; il report dice che cosa non è stato confrontato.
 *
 * Uscita: 0 verde, 1 errori nelle pagine, 2 controllo non completato.
 */
/* global document, getComputedStyle, innerWidth, location, window */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { legacyRedirects, localizedHref, MIGRATED } from "../../src/import/i18n/routes.js";
import { resolveFile, startServer } from "../crawl-url-map.mjs";
import { anniAttesi, problemiBlocco, problemiFonte, problemiParita, problemiSchedaSemplice } from "./attese.mjs";
import { chromePath } from "./browser.js";
import { GRAFICO, problemiVista, vistaAttesa } from "./vista.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const LARGHEZZE = [375, 768, 1440];
const TEMI = ["light", "dark"];
const ATTESA = 15000;
// Foglio di stile esterno che Framework inserisce in ogni pagina del sito. È una
// questione del sito e non di una scheda: qui riceve una risposta vuota, così la
// prova non usa la rete. Ogni altra richiesta esterna è un errore.
const ESTERNO_NOTO = "https://fonts.googleapis.com/css2?family=Source+Serif+4";

export class NonCompletato extends Error {}

function argomenti(argv) {
  const nomi = { "--dataset": "dataset", "--lingua": "lingua", "--dist": "dist", "--out": "out", "--parallelo": "parallelo" };
  const o = { dist: join(ROOT, "dist/observable"), out: join(ROOT, "test-results/schede"), parallelo: "2", schermate: true };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--senza-schermate") o.schermate = false;
    else if (nomi[argv[i]] && argv[i + 1]) o[nomi[argv[i]]] = argv[(i += 1)];
    else throw new NonCompletato(`argomento non valido: ${argv[i]}`);
  }
  if (o.lingua && !["it", "en"].includes(o.lingua)) throw new NonCompletato(`lingua non valida: ${o.lingua}`);
  o.parallelo = Number(o.parallelo);
  if (!Number.isInteger(o.parallelo) || o.parallelo < 1) throw new NonCompletato("--parallelo vuole un intero positivo");
  return { ...o, dist: resolve(o.dist), out: resolve(o.out) };
}

/** Schede dello stesso build che si sta controllando. */
function schedeDelBuild(dist) {
  const dir = join(dist, "_file/data");
  const file = existsSync(dir) ? readdirSync(dir).filter((f) => /^cards\.[0-9a-f]+\.json$/.test(f)) : [];
  if (file.length !== 1) throw new NonCompletato(`atteso un cards.json in ${dir}, trovati ${file.length}: esegui prima la build`);
  return JSON.parse(readFileSync(join(dir, file[0]), "utf-8"));
}

const LINGUE = ["it", "en"];
const percorso = (slug, lingua, unificata) => localizedHref(unificata ? "catalog-detail" : "data-card", lingua, { slug }).href;

/**
 * Inventario delle pagine da controllare: `{ slug, lingua, path, unificata }`.
 * Le pagine unificate attese sono quelle di `migrati`, in entrambe le lingue, e si
 * verificano tutte anche quando se ne controlla solo una parte. Il confronto con
 * i file del build va nei due sensi: una pagina attesa assente, o una presente
 * ma non attesa, ferma il controllo.
 */
export function inventario({ dist, dataset, lingua }, cards, migrati = MIGRATED) {
  const pagina = (slug, l, unificata) => {
    const path = percorso(slug, l, unificata);
    // Solo un file HTML: il server risponde 200 anche per un file senza estensione.
    const file = resolveFile(dist, path);
    if (!file || extname(file) !== ".html") throw new NonCompletato(`${path}: pagina attesa assente dal build`);
    return { slug, lingua: l, path, unificata };
  };
  const unificate = migrati.flatMap((slug) => LINGUE.map((l) => pagina(slug, l, true)));
  for (const l of LINGUE) {
    const dir = join(dist, dirname(percorso("x", l, true)));
    const estranei = (existsSync(dir) ? readdirSync(dir) : []).filter((f) => !migrati.includes(f.replace(/\.html$/, "")));
    if (estranei.length) throw new NonCompletato(`pagine nel build ma non tra le rotte attese, in ${dir}: ${estranei.join(", ")}`);
  }
  const slugs = dataset === undefined ? [...migrati] : [...new Set(dataset.split(",").map((s) => s.trim()).filter(Boolean))];
  if (!slugs.length) throw new NonCompletato("nessuna pagina unificata attesa");
  for (const slug of slugs) if (!cards[slug]) throw new NonCompletato(`${slug}: nessuna scheda nel build`);
  const lingue = lingua ? [lingua] : LINGUE;
  return slugs.flatMap((slug) => lingue.map((l) => unificate.find((p) => p.slug === slug && p.lingua === l) ?? pagina(slug, l, false)));
}

const chiaveVariante = (path, larghezza, tema) => `${path} ${larghezza} ${tema}`;

/** Le sei configurazioni di ogni pagina: tre larghezze per due temi. */
export const variantiAttese = (pagine) => pagine.flatMap(({ path }) => LARGHEZZE.flatMap((w) => TEMI.map((t) => chiaveVariante(path, w, t))));

/** Ogni variante attesa deve risultare eseguita, con il contenuto letto per ogni pagina. */
export function verificaCopertura(pagine, eseguite) {
  const mancanti = variantiAttese(pagine).filter((v) => !eseguite.has(v));
  if (mancanti.length) throw new NonCompletato(`varianti non eseguite: ${mancanti.join("; ")}`);
  const nonLette = pagine.filter((p) => !p.letta);
  if (nonLette.length) throw new NonCompletato(`contenuto non confrontato: ${nonLette.map((p) => p.path).join(", ")}`);
}

/** Chiude browser e server, ciascuno anche se l'altro fallisce; poi segnala il primo errore. */
export async function chiudi(browser, server) {
  const esiti = await Promise.allSettled([
    (async () => browser?.close())(),
    new Promise((ok, ko) => {
      server.close((e) => (e ? ko(e) : ok()));
      server.closeAllConnections();
    }),
  ]);
  const errore = esiti.find((e) => e.status === "rejected");
  if (errore) throw errore.reason;
}

// ── Nel browser ─────────────────────────────────────────────────────────────

/** Pagina pronta: celle risolte, grafici disegnati, caratteri caricati. */
const pronta = () =>
  !document.querySelector("observablehq-loading") &&
  [...document.querySelectorAll("[data-ds-chart]")].every((h) => h.closest("[hidden]") || h.querySelector("svg")) &&
  // Scheda non unificata: i blocchi arrivano dopo la misura della colonna.
  [...document.querySelectorAll(".dcl-blocks")].every((b) => b.childElementCount) &&
  document.fonts.status === "loaded";

function larghezzaPagina() {
  const oltre = document.documentElement.scrollWidth - innerWidth;
  if (oltre <= 0) return null;
  const el = [...document.querySelectorAll("body *:not(svg *)")].filter((e) => getComputedStyle(e).position !== "fixed").sort((a, b) => b.getBoundingClientRect().right - a.getBoundingClientRect().right)[0];
  return `${oltre} px oltre la finestra${el ? ` (${el.tagName.toLowerCase()}.${String(el.className?.baseVal ?? el.className).split(" ")[0]})` : ""}`;
}

/** Tutto ciò che si confronta con la scheda e con l'altra lingua. */
function leggi(grafico) {
  const testo = (e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim();
  const tutti = (sel, base = document) => [...base.querySelectorAll(sel)];
  const tabella = (t) => t && { didascalia: testo(t.caption), teste: [...t.tHead.rows[0].cells].map(testo), righe: [...t.tBodies[0].rows].map((r) => [...r.cells].map(testo)) };
  const editoriali = "h1, .dcl-pagehead .dcl-lead, [data-ds-title], [data-ds-kpi] h3, [data-ds-block] .dcl-ds-notes > p, [data-ds-block] thead th";
  return {
    lingua: document.documentElement.lang,
    altraLingua: tutti("a[hreflang][data-dcl-lang]").map((a) => new URL(a.href).pathname),
    errori: tutti(".observablehq--error").map(testo),
    sezioni: tutti(".dcl-ds-frame, .dcl-aside-card").length,
    campi: tutti("[data-field]").map((e) => e.dataset.field),
    anni: tutti("[data-ds-year] option").map((e) => e.value),
    collegati: tutti(".dcl-rel").map((a) => new URL(a.href).pathname.split("/").at(-1)),
    italiani: tutti(editoriali).filter((e) => e.lang === "it").map(testo),
    fonte: tutti('[data-field="card.source"]').map(testo),
    licenza: tutti('[data-field="card.license"]').map(testo),
    piedi: tutti("[data-ds-block]").map((b) => testo(b.querySelector(".dcl-ds-frame-foot"))),
    avviso: testo(document.querySelector(".dcl-frame-notice")),
    link: tutti("main a[href]").map((a) => a.href),
    interni: [...new Set(tutti("a[href]").map((a) => new URL(a.href)).filter((u) => u.origin === location.origin).map((u) => u.pathname))],
    // Scheda non ancora unificata (`/schede/<slug>`).
    semplice: {
      nome: testo(document.querySelector("main h1")),
      titoli: tutti(".dcl-blocks h2").map(testo),
      kpi: tutti(".dcl-blocks .card").map((k) => [testo(k.querySelector("h3")), testo(k.querySelector(".big"))]),
      tabelle: tutti(".dcl-blocks table").map(tabella),
      grafici: tutti(".dcl-blocks").flatMap((b) => tutti(grafico, b)).length,
      voci: tutti("main li").map(testo),
      link: tutti("main li a[href]").map((a) => a.href),
    },
    blocchi: tutti("[data-ds-block]").map((b) => ({
      titolo: testo(b.querySelector("[data-ds-title]")),
      grafici: tutti("[data-ds-chart]", b).flatMap((h) => tutti(grafico, h)).length,
      tabella: tabella(b.querySelector("[data-ds-table] table")),
      kpi: tutti(".dcl-ds-kpi", b).map((k) => [testo(k.querySelector("h3")), testo(k.querySelector(".dcl-ds-kpi-value"))]),
      note: { numero: tutti(".dcl-ds-notes > p", b).length, nonDisegnati: testo(b.querySelector("[data-ds-not-drawn]")) },
    })),
  };
}

const axeNelBrowser = async () =>
  (await window.axe.run({ resultTypes: ["violations"] })).violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes[0].target.join(" ")}`);

// ── Controlli ───────────────────────────────────────────────────────────────

/** Guasti del server locale: il controllo non è completato. */
const guasti = new Set();

/** Apre una pagina (senza `path` resta vuota) e raccoglie errori JavaScript, risposte non riuscite e richieste esterne. */
async function apri(browser, base, path, { larghezza = 1440, tema = "light" } = {}) {
  const context = await browser.newContext({ viewport: { width: larghezza, height: 900 }, colorScheme: tema, reducedMotion: "reduce" });
  await context.addInitScript((t) => localStorage.setItem("dcl-theme", t), tema);
  const page = await context.newPage();
  const errori = [];
  page.on("pageerror", (e) => errori.push(`JavaScript: ${e.message}`));
  // Le risorse mancanti arrivano già, con l'indirizzo, dai due eventi sotto.
  page.on("console", (m) => m.type() === "error" && !m.text().startsWith("Failed to load resource") && errori.push(`console: ${m.text()}`));
  page.on("requestfailed", (r) => r.url().startsWith(base) && r.failure()?.errorText !== "net::ERR_ABORTED" && errori.push(`richiesta fallita: ${r.url().slice(base.length)}`));
  page.on("response", (r) => {
    const esito = `HTTP ${r.status()}: ${new URL(r.url()).pathname}`;
    if (r.status() >= 400) errori.push(esito);
    if (r.status() >= 500) guasti.add(esito); // il server è il nostro: un suo guasto non è un errore della pagina
  });
  await context.route((u) => u.origin !== base, (r) => {
    if (r.request().url().startsWith(ESTERNO_NOTO)) return r.fulfill({ contentType: "text/css", body: "" });
    errori.push(`richiesta esterna: ${r.request().url()}`);
    return r.abort();
  });
  if (path) await page.goto(base + path, { waitUntil: "networkidle", timeout: 60000 });
  return { context, page, errori };
}

async function attendiPronta(page, errori) {
  try {
    await page.waitForFunction(pronta, null, { timeout: ATTESA });
  } catch (e) {
    if (e.name !== "TimeoutError") throw e;
    errori.push(`pagina non completa dopo ${ATTESA / 1000} s`);
  }
}

/** Una variante: resa, scorrimento e axe nella vista iniziale e con tutte le tabelle aperte. */
async function variante(ctx, pagina, larghezza, tema) {
  const { browser, base, axe, o } = ctx;
  const { context, page, errori } = await apri(browser, base, pagina.path, { larghezza, tema });
  try {
    await attendiPronta(page, errori);
    // La configurazione si legge dalla pagina: conta quella effettiva, non quella richiesta.
    const effettiva = await page.evaluate(() => [innerWidth, window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"]);
    await page.evaluate(axe);
    const esamina = async (vista) => {
      const oltre = await page.evaluate(larghezzaPagina);
      if (oltre) errori.push(`${vista}, scorrimento orizzontale: ${oltre}`);
      for (const v of await page.evaluate(axeNelBrowser)) errori.push(`${vista}, axe: ${v}`);
    };
    await esamina("vista iniziale");
    // In ogni variante: un colore o una larghezza possono far sparire un contenuto solo lì.
    const card = ctx.cards[pagina.slug];
    const anni = anniAttesi(card.blocks);
    const scelto = pagina.unificata && anni.length > 1 ? anni[0] : null;
    errori.push(...(await problemiVista(page, vistaAttesa(card, pagina.unificata, { scelto }), { lingua: pagina.lingua })));
    if (o.schermate) await page.screenshot({ path: join(o.out, nomeSchermata(pagina, larghezza, tema)), fullPage: true });
    // La prova dei valori parte dalla vista grafico, quindi prima delle tabelle.
    const letta = larghezza === 1440 && tema === "light" ? await contenuto(ctx, pagina, page, errori) : null;
    const tabelle = page.locator("[data-ds-block] [role=tab]:nth-of-type(2)");
    for (let i = 0; i < (await tabelle.count()); i += 1) {
      await tabelle.nth(i).click();
      const aperta = await tabelle.nth(i).evaluate((t) => t.getAttribute("aria-selected") === "true" && !document.getElementById(t.getAttribute("aria-controls")).hidden);
      if (!aperta) errori.push(`blocco con tabella ${i + 1}: la scheda «Tabella» non apre la tabella`);
    }
    if (await tabelle.count()) {
      await esamina("vista tabella");
      const problemi = await problemiVista(page, vistaAttesa(card, true, { scelto, vista: "tabella" }), { lingua: pagina.lingua });
      errori.push(...problemi.filter((p) => !errori.includes(p)).map((p) => `vista tabella, ${p}`));
    }
    // La larghezza minima del sito: solo lo scorrimento, senza una variante a parte.
    if (larghezza === LARGHEZZE[0] && tema === "light") {
      await page.setViewportSize({ width: 320, height: 900 });
      await page.waitForTimeout(300); // ridisegno dei grafici
      const oltre = await page.evaluate(larghezzaPagina);
      if (oltre) errori.push(`a 320 px, scorrimento orizzontale: ${oltre}`);
    }
    return { errori: [...new Set(errori)], letta, variante: chiaveVariante(pagina.path, ...effettiva) };
  } finally {
    await context.close();
  }
}

/** Contenuto di una pagina contro la scheda, per ogni anno del selettore. */
async function contenuto({ cards }, pagina, page, errori) {
  const { slug, lingua, unificata } = pagina;
  const card = cards[slug];
  const letta = await page.evaluate(leggi, GRAFICO);
  errori.push(...letta.errori.map((e) => `cella in errore: ${e}`));
  if (letta.lingua !== lingua) errori.push(`lingua della pagina «${letta.lingua}», attesa «${lingua}»`);
  const altra = localizedHref(unificata ? "catalog-detail" : "data-card", lingua === "it" ? "en" : "it", { slug }).href;
  if (!letta.altraLingua.includes(altra)) errori.push(`il selettore della lingua non porta a ${altra}`);
  if (!unificata) {
    errori.push(...problemiSchedaSemplice(card, letta.semplice, lingua));
    return letta;
  }
  errori.push(...problemiFonte(card, letta, lingua));
  const anni = anniAttesi(card.blocks);
  const scelte = anni.length > 1 ? anni : [null];
  if (letta.anni.join() !== scelte.filter((a) => a !== null).join()) errori.push(`anni del selettore: ${letta.anni.join(", ")}`);
  if (letta.blocchi.length !== card.blocks.length) errori.push(`${letta.blocchi.length} blocchi in pagina, ${card.blocks.length} nella scheda`);
  const problemi = new Map();
  for (const scelto of scelte) {
    if (scelto !== null && scelto !== anni[0]) await page.selectOption("[data-ds-year]", String(scelto));
    const { blocchi } = scelto === scelte[0] ? letta : await page.evaluate(leggi, GRAFICO);
    // All'apertura la visibilità l'ha già controllata la variante.
    if (scelto !== scelte[0]) {
      for (const p of await problemiVista(page, vistaAttesa(card, true, { scelto }), { lingua })) problemi.set(p, [...(problemi.get(p) ?? []), scelto]);
    }
    for (const [i, b] of card.blocks.entries()) {
      for (const p of problemiBlocco(b, blocchi[i], { locale: lingua, scelto })) {
        const k = `blocco ${i + 1} (${b.type}): ${p}`;
        problemi.set(k, [...(problemi.get(k) ?? []), scelto]);
      }
    }
  }
  for (const [p, a] of problemi) errori.push(a.length > 1 && a.length < scelte.length ? `${p} [anni ${a.join(", ")}]` : p);
  if (scelte.length > 1) await page.selectOption("[data-ds-year]", String(anni[0]));
  return letta;
}

/** Rimandi delle vecchie rotte: arrivo sulla pagina giusta, con parametri e ancora. */
async function rimandi({ browser, base }, slug) {
  const out = [];
  const coda = "?anno=2023&x=a%20b#dcl-ds-method";
  for (const { from, to } of legacyRedirects([slug])) {
    const { context, page } = await apri(browser, base, null);
    try {
      await page.goto(base + from + coda, { waitUntil: "commit" });
      await page.waitForURL((u) => u.pathname === to, { timeout: 5000 }).catch(() => {});
      const arrivo = page.url().slice(base.length);
      if (arrivo !== to + coda) out.push(`rimando ${from}: arriva a ${arrivo}`);
      const html = await (await fetch(base + from)).text();
      if (!/<meta name="robots" content="noindex">/.test(html)) out.push(`rimando ${from}: senza noindex`);
      if (!html.includes(`url=${to}"`)) out.push(`rimando ${from}: senza rimando per chi non usa JavaScript`);
    } finally {
      await context.close();
    }
  }
  return out;
}

async function linkInterni({ base, link }, letta) {
  const rotti = [];
  for (const p of letta.interni) {
    if (!link.has(p)) link.set(p, (await fetch(base + p)).status);
    if (link.get(p) >= 500) guasti.add(`HTTP ${link.get(p)}: ${p}`);
    if (link.get(p) !== 200) rotti.push(`link interno ${p}: ${link.get(p)}`);
  }
  return rotti;
}

// ── Report ──────────────────────────────────────────────────────────────────

const nomeSchermata = ({ slug, lingua }, larghezza, tema) => `${slug}_${lingua}_${larghezza}_${tema}.png`;

/** Tavola di un dataset: tutte le varianti, IT accanto a EN, in un file da aprire nel browser. */
function tavola(slug, lingue) {
  const colonna = (l, w, t) => `<figure><figcaption>${l.toUpperCase()} · ${w} px · ${t === "light" ? "chiaro" : "scuro"}</figcaption><a href="${nomeSchermata({ slug, lingua: l }, w, t)}"><img loading="lazy" alt="" src="${nomeSchermata({ slug, lingua: l }, w, t)}"></a></figure>`;
  const righe = LARGHEZZE.map((w) => `<section>${TEMI.flatMap((t) => lingue.map((l) => colonna(l, w, t))).join("")}</section>`).join("\n");
  return `<!doctype html>\n<html lang="it"><meta charset="utf-8"><title>${slug}</title>
<style>body{font:14px system-ui;margin:16px}section{display:flex;gap:12px;align-items:flex-start;margin-bottom:32px}figure{margin:0;flex:1;min-width:0}img{width:100%;border:1px solid #999}</style>
<h1>${slug}</h1>\n${righe}</html>\n`;
}

function markdown({ pagine: p, dataset, stato, secondi, copertura: c }) {
  const righe = [
    "# Controlli nel browser delle pagine dei dataset", "",
    `Esito: **${stato}** · ${p.length} pagine, ${c.varianti} varianti su ${c.variantiAttese}, ${secondi} s`, "",
    `Pagine unificate attese: ${c.unificateAttese}, controllate: ${c.unificateControllate}.${c.nonControllate.length ? ` Non controllate perché escluse dalle opzioni: ${c.nonControllate.join(", ")}.` : ""}`, "",
    ...(c.schedeEscluse.length ? [`Schede non ancora unificate, fuori da questo controllo: ${c.schedeEscluse.join(", ")}.`, ""] : []),
    "| Pagina | Controlli | Errori |", "| --- | --- | --- |",
    ...p.map((x) => `| ${x.path} | ${x.unificata ? "completi" : "ridotti: valori di serie, mappe, composizioni e barre, altri anni, parità IT/EN e rimandi non confrontati"} | ${x.errori.length} |`), "",
  ];
  for (const x of [...p.map((y) => [y.path, y.errori]), ...dataset.map((y) => [`${y.slug} (IT/EN, rimandi, link)`, y.errori])]) {
    if (x[1].length) righe.push(`## ${x[0]}`, "", ...x[1].map((e) => `- ${e}`), "");
  }
  righe.push("I valori si confrontano nelle tabelle equivalenti e negli indicatori; dei grafici si controlla che siano visibili con i segni attesi, non la posizione né la grandezza dei segni.", "");
  righe.push("Restano alla revisione umana: contenuti, note, traduzione, giudizio grafico, lettore di schermo.", "");
  return righe.join("\n");
}

async function main() {
  const inizio = Date.now();
  const o = argomenti(process.argv.slice(2));
  // Un report precedente non deve restare accanto a un controllo non completato.
  for (const f of ["report.md", "report.json"]) rmSync(join(o.out, f), { force: true });
  const cards = schedeDelBuild(o.dist);
  const elenco = inventario(o, cards).map((p) => ({ ...p, errori: [], letta: null }));
  const eseguite = new Set();
  mkdirSync(o.out, { recursive: true });
  const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf-8");
  const server = await startServer(o.dist);
  let browser;
  try {
    browser = await chromium.launch({ executablePath: chromePath() });
    const ctx = { browser, base: `http://127.0.0.1:${server.address().port}`, axe, o, cards, link: new Map() };
    const coda = elenco.flatMap((p) => LARGHEZZE.flatMap((w) => TEMI.map((t) => ({ p, w, t }))));
    const lavora = async () => {
      for (let v = coda.shift(); v; v = coda.shift()) {
        const t0 = Date.now();
        const { errori, letta, variante: eseguita } = await variante(ctx, v.p, v.w, v.t);
        eseguite.add(eseguita);
        if (letta) v.p.letta = letta;
        v.p.errori.push(...errori.map((e) => `${v.w} px ${v.t === "light" ? "chiaro" : "scuro"}: ${e}`));
        console.log(`${errori.length ? "✗" : "✓"} ${v.p.path} ${v.w} ${v.t} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        for (const e of errori) console.log(`    ${e}`);
      }
    };
    await Promise.all(Array.from({ length: o.parallelo }, lavora));
    verificaCopertura(elenco, eseguite);

    const dataset = [];
    for (const slug of new Set(elenco.map((p) => p.slug))) {
      const sue = elenco.filter((p) => p.slug === slug);
      const errori = [];
      for (const p of sue) errori.push(...(await linkInterni(ctx, p.letta)));
      if (sue[0].unificata) {
        errori.push(...(await rimandi(ctx, slug)));
        if (sue.length === 2) errori.push(...problemiParita(sue[0].letta, sue[1].letta));
      }
      dataset.push({ slug, errori: [...new Set(errori)] });
      if (o.schermate) writeFileSync(join(o.out, `tavola_${slug}.html`), tavola(slug, sue.map((p) => p.lingua)));
    }

    if (guasti.size) throw new NonCompletato(`guasto del server locale: ${[...guasti].join("; ")}`);

    const unificate = MIGRATED.flatMap((slug) => LINGUE.map((l) => percorso(slug, l, true)));
    const controllate = elenco.map((p) => p.path);
    const totale = [...elenco, ...dataset].reduce((n, x) => n + x.errori.length, 0);
    const esito = {
      stato: totale ? `${totale} errori` : "verde",
      secondi: Math.round((Date.now() - inizio) / 1000),
      pagine: elenco.map(({ slug, lingua, path, unificata, errori }) => ({ slug, lingua, path, unificata, errori })),
      dataset,
      copertura: {
        varianti: eseguite.size,
        variantiAttese: variantiAttese(elenco).length,
        unificateAttese: unificate.length,
        unificateControllate: unificate.filter((p) => controllate.includes(p)).length,
        nonControllate: unificate.filter((p) => !controllate.includes(p)),
        schedeEscluse: Object.keys(cards).filter((s) => !MIGRATED.includes(s) && !elenco.some((p) => p.slug === s)),
      },
    };
    writeFileSync(join(o.out, "report.json"), `${JSON.stringify(esito, null, 2)}\n`);
    writeFileSync(join(o.out, "report.md"), markdown(esito));
    for (const { slug, errori } of dataset) for (const e of errori) console.log(`✗ ${slug}: ${e}`);
    console.log(`${esito.stato} in ${esito.secondi} s; report in ${o.out}`);
    return totale ? 1 : 0;
  } finally {
    await chiudi(browser, server);
  }
}

const nonCompletato = (e) => console.error(`controllo non completato: ${e instanceof NonCompletato ? e.message : (e?.stack ?? e)}`);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // Un errore fuori da `main` uscirebbe con 1, che qui significa «errori nelle pagine».
  for (const evento of ["uncaughtException", "unhandledRejection"]) {
    process.on(evento, (e) => {
      nonCompletato(e);
      process.exit(2);
    });
  }
  try {
    process.exitCode = await main();
  } catch (e) {
    nonCompletato(e);
    process.exitCode = 2;
  }
}
