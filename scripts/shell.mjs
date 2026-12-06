/**
 * shell.mjs — shell unica della piattaforma (U-03, platform-prototype#9).
 *
 * Trasposizione in HTML statico di `src/components/PublicShell.tsx` e
 * `BrandMark.tsx` di platform-prototype, che è il riferimento vincolante
 * (decisione di Matteo, 2026-12-03): stessa struttura, stesse misure, stesse
 * icone, stesso comportamento responsive. Il comportamento interattivo
 * (menu, pannello di ricerca, tema) è in SHELL_SCRIPT, senza dipendenze.
 *
 * Valori di colore e font: solo token `--dcl-*` (U-01, nomi da
 * `src/styles/tokens.css` del prototipo). Qui nessun valore.
 *
 * R-07: la shell si verifica su una sola pagina reale prima di estenderla,
 * quindi SHELL_PATHS contiene solo la homepage. Le altre pagine restano
 * invariate finché la verifica non è chiusa.
 */

import { icon } from "../src/import/icons.js";

/**
 * Pagine su cui la shell è attiva. R-07: verificata prima sulla homepage
 * (approvata come struttura da Matteo, 2026-12-03), poi estesa a tutte le
 * pagine su sua richiesta, in modo che header, breadcrumb, footer e tema
 * restino coerenti in tutta la navigazione. `null` = tutte.
 */
export const SHELL_PATHS = null;

/** Selettore tema Sistema/Chiaro/Scuro (R-05), come nel prototipo. */
export const THEME_TOGGLE = true;

/**
 * Tema al primo accesso: "Sistema", come nel prototipo (decisione di Matteo,
 * 2026-12-03). R-05 chiede "chiaro al primo accesso": il riallineamento resta
 * tracciato in platform-prototype#9 e cambia solo questa costante.
 */
export const DEFAULT_THEME = "system";

const OFFICIAL = {
  githubOrg: "https://github.com/dataciviclab",
};

/**
 * Rotte della piattaforma. `href: null` = pagina non ancora esistente in
 * Explorer: la voce resta nella struttura del prototipo ma non è un link
 * (niente link rotti, niente funzioni simulate). `pending` dice chi la porta.
 */
export const ROUTES = {
  home: { href: "/", label: "DataCivicLab" },
  explorer: { href: "/esplora", label: "Esplora", match: ["/esplora", "/catalogo", "/temi", "/dataset", "/schede", "/cross-views"] },
  catalog: { href: "/catalogo", label: "Catalogo dataset", match: ["/catalogo"] },
  observatories: { href: null, label: "Osservatori", pending: "Osservatorio fonti: I-17 (#7)" },
  visualizations: { href: null, label: "Visualizzazioni", pending: "Visualizzazioni: I-13 (#16)" },
  projects: { href: "/progetti/", label: "Progetti", match: ["/progetti"] },
  methodology: { href: "/metodo/", label: "Metodo", match: ["/metodo"] },
  collaborations: { href: "/collaborazioni", label: "Collaborazioni", match: ["/collaborazioni"] },
  about: { href: "/chi-siamo", label: "Chi siamo e team", match: ["/chi-siamo"] },
  community: { href: "/community", label: "Community open source", match: ["/community"] },
  documentation: { href: "/metodo/documentazione/", label: "Documentazione tecnica", match: ["/metodo/documentazione"] },
  contacts: { href: "/contatti", label: "Contatti e Domanda civica", match: ["/contatti"] },
  labOps: { href: null, label: "Lab Ops", pending: "Lab Ops: I-20 (#19)" },
};

/** Navigazione desktop (lg+), ordine del prototipo. `xlOnly`: solo da 1280 px. */
export const NAV = [
  { id: "explorer" },
  { id: "observatories" },
  { id: "projects" },
  { id: "methodology" },
  { id: "collaborations", xlOnly: true },
];

/** Menu "Il Lab", con i sottotitoli del prototipo. */
export const LAB_MENU = [
  { id: "collaborations", sub: "Enti, PA, fondazioni e organizzazioni", onlyBelowXl: true },
  { id: "about", sub: "Membri, principi e governance" },
  { id: "community", sub: "Partecipazione libera e gratuita" },
  { id: "documentation", sub: "Strumenti open source e contratto dataset.yml" },
  { id: "visualizations", sub: "Grafici, mappa GeoJSON e tabelle" },
  { id: "contacts", sub: "Canali ufficiali e Domanda civica" },
];

/** Menu mobile e tablet: griglia a due colonne del prototipo. */
export const MOBILE_NAV = [
  "explorer", "catalog", "observatories", "visualizations", "projects", "methodology",
  "collaborations", "community", "about", "documentation", "contacts", "labOps",
];

export const FOOTER_COLUMNS = [
  { title: "Piattaforma", items: ["explorer", "catalog", "observatories", "visualizations", "projects"] },
  { title: "Partecipa e collabora", items: ["collaborations", "community", "methodology", "about", "contacts"] },
  { title: "Area tecnica e standard", items: ["labOps", "documentation"], mono: true },
];

/** Testi della shell, da `src/i18n/it.json` del prototipo. */
export const TEXT = {
  skipLink: "Salta al contenuto principale",
  globalSearch: "Ricerca globale",
  openSearch: "Apri ricerca globale",
  lab: "Il Lab",
  ctaQuestion: "Proponi una domanda",
  openMenu: "Apri menu di navigazione",
  taglineShort: "Progetto civico open source sui dati pubblici italiani",
  footerSub: "Laboratorio di competenze sui dati pubblici italiani. Conoscenza come bene comune, trasparenza, indipendenza della ricerca e collaborazione aperta.",
  footerMeta: "Catalogo aggiornato al",
  footerOpenNote: "Codice, metodi e standard aperti",
  footerSnapshot: "Snapshot dei dati",
  footerStatement: "DataCivicLab è un progetto civico open source.",
};

/** Anchor del contenuto principale: è nella pagina, non nell'header. */
export const MAIN_ANCHOR = "dcl-main-content";

/**
 * Pagine già trasposte dal prototipo: contengono l'anchor `#dcl-main-content`
 * nel loro Markdown. Sulle altre (template ancora di Framework) lo skip link e
 * l'anchor li crea lo script, così Framework non segnala link rotti.
 */
export const TEMPLATE_PAGES = ["/", "/esplora", "/catalogo", "/progetti/", "/metodo/", "/chi-siamo", "/collaborazioni", "/community", "/contatti", "/metodo/documentazione/"];

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (c) => ESC[c]);
}

/** Path di Framework per la homepage: "/index" e "/" valgono entrambi "/". */
export function normalizeShellPath(path = "/") {
  const p = String(path).replace(/\/index$/, "/").replace(/\.html$/, "");
  return p === "" ? "/" : p;
}

export function isShellPath(path) {
  return SHELL_PATHS === null || SHELL_PATHS.includes(normalizeShellPath(path));
}

function isActive(route, path) {
  const p = normalizeShellPath(path);
  return (route.match || []).some((m) => p === m || p.startsWith(`${m}/`));
}

const GITHUB_MARK = `<svg class="dcl-icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.530 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"/></svg>`;

/**
 * Griglia Civica B: geometria di `BrandMark.tsx` e degli asset canonici, tutti i 7
 * rettangoli in currentColor. D-C (26/11): marchio del sito interamente monocromatico,
 * `#000000` su fondo chiaro e `#FFFFFF` su fondo scuro, nessun modulo d'accento.
 */
export function brandMark(size = 30) {
  return `<svg class="dcl-mark" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false"><rect x="2.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="4" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="2.5" y="11" width="5" height="10.5" rx="0.75" fill="currentColor"/><rect x="9.5" y="11" width="5" height="5" rx="0.75" fill="currentColor"/><rect x="9.5" y="17.5" width="10.5" height="4" rx="0.75" fill="currentColor"/><rect x="16.5" y="11" width="3.5" height="5" rx="0.75" fill="currentColor"/><rect x="16.5" y="2" width="5.5" height="5.5" rx="1" fill="currentColor"/></svg>`;
}

/** Lockup: marchio + wordmark (header md 30/20 px, footer sm 26/18 px). */
export function brandLockup(size = "md") {
  const px = size === "sm" ? 26 : 30;
  return `<span class="dcl-lockup dcl-lockup-${size}">${brandMark(px)}<span class="dcl-wordmark">DataCivicLab</span></span>`;
}

/** Tooltip del prototipo (decorativo: il nome accessibile sta sul controllo). */
function tooltip(label, cls = "") {
  return `<span class="dcl-tooltip ${cls}" aria-hidden="true">${escapeHtml(label)}</span>`;
}

/**
 * Etichetta testuale delle voci non ancora disponibili (R-06, WCAG 1.4.1 e
 * 1.3.1): lo stato non è affidato al solo colore ed è letto dagli screen
 * reader. Stesso schema « · in arrivo» della pagina Documentazione. Lo spazio sta
 * fuori dall'etichetta: se manca posto, «· in arrivo» scende a capo intero.
 */
export const PENDING_LABEL = ` <span class="dcl-pending-label">· in arrivo</span>`;

/**
 * Collegamento a una rotta. Se la pagina non esiste ancora, la voce resta
 * visibile ma non è un link né un elemento focalizzabile: testo seguito da
 * «in arrivo». Nel title solo l'attività che la porterà, senza ripetere lo
 * stato (il title è la descrizione accessibile). Con `inner` l'etichetta la
 * mette il chiamante.
 */
export function routeLink(id, path, cls, { label, inner } = {}) {
  const route = ROUTES[id];
  const text = inner ?? escapeHtml(label ?? route.label);
  if (!route.href) {
    return `<span class="${cls} is-pending" title="${escapeHtml(route.pending)}">${inner ?? `<span><span class="dcl-pending-name">${text}</span>${PENDING_LABEL}</span>`}</span>`;
  }
  const current = isActive(route, path) ? ' aria-current="page"' : "";
  return `<a class="${cls}" href="${escapeHtml(route.href)}"${current}>${text}</a>`;
}

function themeControl(size) {
  const options = [
    ["system", "Tema di sistema", "monitor"],
    ["light", "Tema chiaro", "sun"],
    ["dark", "Tema scuro", "moon"],
  ];
  const buttons = options
    .map(([id, label, ic]) => `<button type="button" class="dcl-theme-btn" data-theme-choice="${id}" aria-pressed="${id === DEFAULT_THEME}" aria-label="${label}">${icon(ic)}${tooltip(label, size === "touch" ? "is-top" : "")}</button>`)
    .join("");
  return `<div class="dcl-theme dcl-theme-${size}" role="group" aria-label="Selettore tema">${buttons}</div>`;
}

function githubIconLink(variant) {
  return `<a class="dcl-gh dcl-gh-${variant}" href="${OFFICIAL.githubOrg}" target="_blank" rel="noopener noreferrer" aria-label="DataCivicLab su GitHub">${GITHUB_MARK}${tooltip("DataCivicLab su GitHub", variant === "touch" ? "is-top" : "")}</a>`;
}

/** Barra di servizio: Ricerca globale · IT/EN · Tema · Lab Ops · GitHub. */
function utilityBar(path) {
  const sep = `<span class="dcl-util-sep" aria-hidden="true"></span>`;
  return [
    `<div class="dcl-utility"><div class="dcl-container dcl-utility-inner">`,
    `<button type="button" class="dcl-util-search" data-dcl-search-toggle aria-expanded="false" aria-controls="dcl-search-panel">${icon("search")}<span class="dcl-util-search-label">${TEXT.globalSearch}</span>${tooltip(TEXT.openSearch, "is-left-md")}</button>`,
    sep,
    `<div class="dcl-lang" role="group" aria-label="Lingua">`,
    `<span class="dcl-lang-btn" aria-current="true" lang="it" title="Italiano">it</span>`,
    `<span class="dcl-lang-sep" aria-hidden="true">/</span>`,
    `<span class="dcl-lang-btn is-pending" lang="en" title="English — U-05 (#11)"><span>en<span class="dcl-pending-label" lang="it"> · in arrivo</span></span></span>`,
    `</div>`,
    sep,
    THEME_TOGGLE ? `<div class="dcl-util-md">${themeControl("compact")}</div>${sep}` : "",
    routeLink("labOps", path, "dcl-util-labops"),
    githubIconLink("utility"),
    `</div></div>`,
  ].join("");
}

function labDropdown(path) {
  const groupActive = ["about", "community", "documentation", "contacts"].some((id) => isActive(ROUTES[id], path));
  const items = LAB_MENU.map(({ id, sub, onlyBelowXl }) => {
    const inner = `<span class="dcl-lab-title">${escapeHtml(ROUTES[id].label)}${ROUTES[id].href ? "" : PENDING_LABEL}</span><span class="dcl-lab-sub">${escapeHtml(sub)}</span>`;
    return routeLink(id, path, `dcl-lab-item${onlyBelowXl ? " is-below-xl" : ""}`, { inner });
  }).join("");
  return [
    `<div class="dcl-lab" data-dcl-lab>`,
    `<button type="button" class="dcl-nav-link dcl-lab-toggle${groupActive ? " is-active" : ""}" aria-expanded="false" aria-haspopup="true" aria-controls="dcl-lab-menu">`,
    `<span>${TEXT.lab}</span>${icon("chevron-down", "dcl-icon dcl-chevron")}</button>`,
    `<div class="dcl-lab-menu" id="dcl-lab-menu" hidden>${items}</div>`,
    `</div>`,
  ].join("");
}

/** Barra principale: lockup · navigazione · CTA · menu mobile. */
function mainBar(path) {
  const nav = NAV.map(({ id, xlOnly }) => routeLink(id, path, `dcl-nav-link${xlOnly ? " is-xl" : ""}`)).join("");
  return [
    `<div class="dcl-mainbar"><div class="dcl-container dcl-mainbar-inner">`,
    `<a class="dcl-brand" href="/" aria-label="DataCivicLab Homepage"${normalizeShellPath(path) === "/" ? ' aria-current="page"' : ""}>${brandLockup("md")}</a>`,
    `<nav class="dcl-nav" aria-label="Navigazione principale">${nav}${labDropdown(path)}</nav>`,
    `<div class="dcl-actions">`,
    `<a class="dcl-cta" href="${ROUTES.contacts.href}">${TEXT.ctaQuestion}</a>`,
    `<button type="button" class="dcl-menu-toggle" data-dcl-menu-toggle aria-expanded="false" aria-controls="dcl-mobile-nav" aria-label="${TEXT.openMenu}">${icon("menu", "dcl-icon dcl-icon-open")}${icon("x", "dcl-icon dcl-icon-close")}</button>`,
    `</div>`,
    `</div></div>`,
  ].join("");
}

/**
 * Campo di ricerca del prototipo (`GlobalSearch.tsx`). I risultati li scrive
 * `src/import/shell-search.js` sui dati reali disponibili; finché U-07 (#13)
 * non porta l'indice unico, il gruppo "Fonti" resta dichiaratamente assente.
 */
export function searchField({ closable = true } = {}) {
  return [
    `<div class="dcl-search-box">${icon("search", "dcl-icon dcl-search-icon")}`,
    `<input type="search" class="dcl-search-input" placeholder="Cerca progetti, dataset, pagine..." aria-label="${TEXT.globalSearch}" autocomplete="off">`,
    `<button type="button" class="dcl-search-clear" data-dcl-search-clear aria-label="Cancella la ricerca" hidden>${icon("x")}</button>`,
    closable ? `<button type="button" class="dcl-search-close" data-dcl-search-close>Chiudi</button>` : "",
    `</div>`,
    `<div class="dcl-search-results" aria-live="polite"></div>`,
  ].join("");
}

/** Pannello di ricerca globale (si apre dalla barra di servizio). */
function searchPanel() {
  return [
    `<div class="dcl-search-panel" id="dcl-search-panel" hidden>`,
    `<div class="dcl-search-panel-inner">`,
    `<div class="dcl-search" data-dcl-search>${searchField({ closable: true })}</div>`,
    `</div></div>`,
  ].join("");
}

function mobileNav(path) {
  const items = MOBILE_NAV.map((id) => routeLink(id, path, `dcl-mnav-item${id === "labOps" ? " is-mono" : ""}`)).join("");
  return [
    `<nav class="dcl-mobile-nav" id="dcl-mobile-nav" aria-label="Navigazione mobile" hidden>`,
    `<div class="dcl-mnav-grid">${items}</div>`,
    `<div class="dcl-mnav-tools">${THEME_TOGGLE ? themeControl("touch") : ""}${githubIconLink("touch")}</div>`,
    `<a class="dcl-mnav-cta" href="${ROUTES.contacts.href}">${TEXT.ctaQuestion}</a>`,
    `</nav>`,
  ].join("");
}

/**
 * Comportamento della shell, inline e senza dipendenze: menu "Il Lab", menu
 * mobile, pannello di ricerca (Esc chiude e riporta il focus al pulsante),
 * ricerca globale sull'indice `#dcl-search-data`, breadcrumb sotto l'header
 * (non sticky, come nel prototipo), skip link sulle pagine non ancora
 * trasposte, "Torna su", tema (scelta salvata; "Sistema" segue il sistema).
 */
const SEARCH_UI = {
  icons: { projects: icon("folder-kanban"), datasets: icon("database"), pages: icon("file-text"), arrow: icon("arrow-right") },
  groups: { projects: "Progetti e analisi", datasets: "Dataset nel catalogo", pages: "Pagine della piattaforma" },
  tags: ["rifiuti", "ispra", "aifa", "sanita", "ckan", "energia"],
  skip: TEXT.skipLink,
  // Nomi accessibili per le caselle di selezione di Inputs.table (axe `label`, R-06).
  rowsAll: "Seleziona tutte le righe",
  rowOne: "Seleziona la riga",
  // Contenitori scorrevoli raggiungibili da tastiera (axe `scrollable-region-focusable`, R-06).
  scrollCode: "Blocco di codice scorrevole",
  scrollTable: "Tabella scorrevole",
  anchor: MAIN_ANCHOR,
};

/**
 * Comportamento della shell. Tooltip (R-06, WCAG 1.4.13): il primo Escape chiude
 * solo il tooltip, senza spostare focus o puntatore (un menu aperto si chiude al
 * successivo Escape); torna al nuovo hover o focus. Il clic sul
 * tooltip non attiva il controllo che lo contiene.
 */
export const SHELL_SCRIPT = `<script>(function(){
var UI=${JSON.stringify(SEARCH_UI)};
var d=document.documentElement;
function q(s,r){return (r||document).querySelector(s)}
function qa(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))}
function esc(v){return String(v==null?"":v).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]})}
function setOpen(btn,panel,open){if(!btn||!panel)return;btn.setAttribute("aria-expanded",String(open));btn.classList.toggle("is-open",open);panel.hidden=!open;}
var main=q("#observablehq-main");
if(main){var bc=q("[data-dcl-breadcrumbs]");if(bc)main.parentNode.insertBefore(bc,main);
var band=q("[data-dcl-frame-band]"),aside=q("[data-dcl-frame-aside]");
if(band){main.parentNode.insertBefore(band,main);if(!band.hasAttribute("role")){var bh=q("h1",band);band.setAttribute("role","region");band.setAttribute("aria-label",bh?bh.textContent.trim():document.title);}var notice=q("[data-dcl-frame-notice]",band);var wrap=document.createElement("div");wrap.className="dcl-container dcl-frame"+(band.hasAttribute("data-dcl-prose")?" dcl-page":"");if(notice)wrap.appendChild(notice);var grid=document.createElement("div");grid.className="dcl-frame-grid"+(aside?"":" is-single");var body=document.createElement("div");body.className="dcl-frame-main"+(band.hasAttribute("data-dcl-prose")?" dcl-prose":"");while(main.firstChild)body.appendChild(main.firstChild);grid.appendChild(body);if(aside)grid.appendChild(aside);wrap.appendChild(grid);main.appendChild(wrap);main.classList.add("dcl-framed");}
if(!q("#"+UI.anchor)){var an=document.createElement("span");an.id=UI.anchor;an.tabIndex=-1;main.insertBefore(an,main.firstChild);}
if(!q(".dcl-skip")){var sk=document.createElement("a");sk.className="dcl-skip";sk.href="#"+UI.anchor;sk.textContent=UI.skip;var sh=q(".dcl-shell");if(sh)sh.insertBefore(sk,sh.firstChild);}}
qa("[data-dcl-toc]").forEach(function(ul){var prose=q(".dcl-frame-main")||q(".dcl-prose");if(!prose)return;ul.innerHTML=qa("h2[id]",prose).map(function(h){return '<li><a href="#'+esc(h.id)+'">'+esc(h.textContent.trim())+"</a></li>"}).join("");var card=ul.closest(".dcl-aside-card");if(card&&!ul.children.length)card.hidden=true;});
var lab=q("[data-dcl-lab]"),labBtn=lab&&q("button",lab),labMenu=q("#dcl-lab-menu");
var menuBtn=q("[data-dcl-menu-toggle]"),menu=q("#dcl-mobile-nav");
var searchBtn=q("[data-dcl-search-toggle]"),search=q("#dcl-search-panel");
if(labBtn)labBtn.addEventListener("click",function(e){e.stopPropagation();setOpen(labBtn,labMenu,labMenu.hidden);});
if(menuBtn)menuBtn.addEventListener("click",function(){var o=menu.hidden;setOpen(searchBtn,search,false);setOpen(menuBtn,menu,o);});
if(searchBtn)searchBtn.addEventListener("click",function(){var o=search.hidden;setOpen(menuBtn,menu,false);setOpen(searchBtn,search,o);if(o){var i=q("input",search);if(i)i.focus();}});
document.addEventListener("click",function(e){if(lab&&labMenu&&!lab.contains(e.target))setOpen(labBtn,labMenu,false);var c=e.target.closest&&e.target.closest("[data-dcl-search-close]");if(c){setOpen(searchBtn,search,false);if(searchBtn)searchBtn.focus();}});
document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;var trigger=(search&&!search.hidden&&searchBtn)||(menu&&!menu.hidden&&menuBtn)||(labMenu&&!labMenu.hidden&&labBtn);setOpen(labBtn,labMenu,false);setOpen(menuBtn,menu,false);setOpen(searchBtn,search,false);if(trigger){e.preventDefault();trigger.focus();}});
document.addEventListener("keydown",function(e){if(e.key!=="Escape")return;var t=qa(":is(button,a):is(:hover,:focus-visible):not([data-tip-off]) > .dcl-tooltip");if(!t.length)return;t.forEach(function(n){n.parentElement.setAttribute("data-tip-off","")});e.stopImmediatePropagation();},true);
function tipReset(e){qa("[data-tip-off]").forEach(function(n){if(e.type==="focusout"?n===e.target:!n.contains(e.target))n.removeAttribute("data-tip-off")});}
document.addEventListener("pointerover",tipReset);document.addEventListener("focusout",tipReset);
document.addEventListener("click",function(e){if(e.target.closest&&e.target.closest(".dcl-tooltip")){e.preventDefault();e.stopPropagation();}},true);
function labelTables(root){qa("table input[type=checkbox]",root).forEach(function(c){if(c.hasAttribute("aria-label")||c.labels&&c.labels.length&&c.labels[0].textContent.trim())return;var head=c.closest("thead");if(head){c.setAttribute("aria-label",UI.rowsAll);return}var tr=c.closest("tr"),cell=tr&&tr.querySelector("td:not(:first-child)");c.setAttribute("aria-label",UI.rowOne+(cell?": "+cell.textContent.trim().slice(0,60):" "+(Number(c.value)+1)));});}
function plotGroups(root){qa("svg g[aria-label]:not([role])",root).forEach(function(g){g.setAttribute("role","group")});}
function headingLevels(root){qa("[data-dcl-level]",root).forEach(function(h){h.removeAttribute("aria-level");h.removeAttribute("data-dcl-level")});var prevOwn=1,prev=1;qa("h1,h2,h3,h4,h5,h6",root).forEach(function(h){var own=Number(h.tagName.slice(1)),lvl=own===prevOwn?prev:Math.min(own,prev+1);if(lvl!==own){h.setAttribute("aria-level",String(lvl));h.setAttribute("data-dcl-level","")}prevOwn=own;prev=lvl});}
function scrollRegions(root){qa("pre, .tabella-scroll",root).forEach(function(el){var over=el.scrollWidth>el.clientWidth+1,own=el.getAttribute("data-dcl-scroll");if(over&&own===null&&!el.hasAttribute("tabindex")){var set="t";el.tabIndex=0;if(!el.hasAttribute("role")){el.setAttribute("role","region");set+="r"}if(!el.hasAttribute("aria-label")&&!el.hasAttribute("aria-labelledby")){el.setAttribute("aria-label",el.tagName==="PRE"?UI.scrollCode:UI.scrollTable);set+="l"}el.setAttribute("data-dcl-scroll",set)}else if(!over&&own!==null){el.removeAttribute("tabindex");if(own.indexOf("r")>=0)el.removeAttribute("role");if(own.indexOf("l")>=0)el.removeAttribute("aria-label");el.removeAttribute("data-dcl-scroll")}})}
function a11y(){labelTables(main);plotGroups(main);headingLevels(main);scrollRegions(main)}
if(main){a11y();if(window.MutationObserver){var pend=0;new MutationObserver(function(){if(pend)return;pend=1;(window.requestAnimationFrame||setTimeout)(function(){pend=0;a11y()})}).observe(main,{childList:true,subtree:true})}if(document.fonts&&document.fonts.ready)document.fonts.ready.then(function(){scrollRegions(main)});var rz=0;window.addEventListener("resize",function(){clearTimeout(rz);rz=setTimeout(function(){scrollRegions(main)},150)})}
qa("[data-dcl-top]").forEach(function(b){b.addEventListener("click",function(){var r=window.matchMedia&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;window.scrollTo({top:0,left:0,behavior:r?"auto":"smooth"});});});
function syncTheme(){var c=d.getAttribute("data-theme-choice");qa("button[data-theme-choice]").forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-theme-choice")===c));});}
qa("button[data-theme-choice]").forEach(function(b){b.addEventListener("click",function(){if(window.dclSetTheme)window.dclSetTheme(b.getAttribute("data-theme-choice"));syncTheme();});b.addEventListener("keydown",function(e){if(e.key!=="ArrowRight"&&e.key!=="ArrowLeft")return;e.preventDefault();var g=qa("button[data-theme-choice]",b.parentNode),k=g.indexOf(b),n=g[(k+(e.key==="ArrowRight"?1:g.length-1))%g.length];if(window.dclSetTheme)window.dclSetTheme(n.getAttribute("data-theme-choice"));syncTheme();n.focus();});});
syncTheme();
var data=q("#dcl-search-data"),items=[];try{items=JSON.parse(data?data.textContent:"[]")}catch(e){}
function norm(s){return String(s||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase()}
function find(qs,limit){var t=norm(qs).split(/\\s+/).filter(Boolean),o={projects:[],datasets:[],pages:[]};if(!t.length)return o;items.forEach(function(it){var g=o[it[0]];if(g.length<limit&&t.every(function(x){return it[4].indexOf(x)>=0}))g.push(it)});return o}
var counts={projects:0,datasets:0,pages:0};items.forEach(function(it){counts[it[0]]++});
var tags=UI.tags.filter(function(t){var r=find(t,1);return r.projects.length+r.datasets.length+r.pages.length>0});
var hint="Digita almeno 2 caratteri per cercare tra le "+counts.projects+" schede progetto, i "+counts.datasets+" dataset pubblicati e le "+counts.pages+" pagine. Le fonti dell'Osservatorio arrivano con l'indice unico (U-07).";
function group(k,list){if(!list.length)return "";return '<div class="dcl-sr-group"><div class="dcl-sr-title">'+esc(UI.groups[k])+" ("+list.length+")</div>"+list.map(function(it){return '<a class="dcl-sr-item" href="'+esc(it[3])+'"><span class="dcl-sr-main">'+UI.icons[k]+'<span class="dcl-sr-text"><span class="dcl-sr-name">'+esc(it[1])+'</span><span class="dcl-sr-sub">'+esc(it[2])+"</span></span></span>"+(k==="pages"?'<span class="dcl-sr-path">'+esc(it[3])+"</span>":UI.icons.arrow)+"</a>"}).join("")+"</div>"}
qa("[data-dcl-search]").forEach(function(root){var input=q(".dcl-search-input",root),clear=q("[data-dcl-search-clear]",root),out=q(".dcl-search-results",root);if(!input||!out)return;
function render(){var v=input.value.trim();if(clear)clear.hidden=input.value.length===0;
if(v.length<2){out.innerHTML='<div class="dcl-sr-box dcl-sr-empty"><p>'+esc(hint)+'</p><div class="dcl-sr-tags">'+tags.map(function(t){return '<button type="button" class="dcl-sr-tag" data-tag="'+esc(t)+'">'+esc(t)+"</button>"}).join("")+"</div></div>";return}
var r=find(v,6),n=r.projects.length+r.datasets.length+r.pages.length;
out.innerHTML=n===0?'<div class="dcl-sr-box"><div class="dcl-sr-none">Nessun risultato trovato per «<span class="dcl-mono">'+esc(v)+'</span>»</div><p>Prova con un tema (rifiuti, energia, sanita) o uno slug (ispra-emissioni-ghg).</p><div class="dcl-sr-links"><a href="/progetti/">Progetti'+UI.icons.arrow+'</a><a href="/catalogo">Catalogo dataset'+UI.icons.arrow+"</a></div></div>":'<div class="dcl-sr-box dcl-sr-list">'+group("projects",r.projects)+group("datasets",r.datasets)+group("pages",r.pages)+"</div>"}
input.addEventListener("input",render);if(clear)clear.addEventListener("click",function(){input.value="";render();input.focus()});
out.addEventListener("click",function(e){var tg=e.target.closest&&e.target.closest("[data-tag]");if(tg){input.value=tg.getAttribute("data-tag");render();input.focus()}});render()});
})();</script>`;

/**
 * Script del tema per l'`head`: applica la scelta prima del paint.
 * `data-theme-choice` = scelta (system|light|dark); `data-theme` = tema
 * effettivo (light|dark), l'attributo su cui U-01 espone i token, come in
 * `tokens.css` del prototipo.
 */
export const THEME_SCRIPT = `<script>(function(){var d=document.documentElement,k="dcl-theme",m=window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)");function apply(c){d.setAttribute("data-theme-choice",c);d.setAttribute("data-theme",c==="system"?(m&&m.matches?"dark":"light"):c);}var v;try{v=localStorage.getItem(k)}catch(e){}if(v!=="light"&&v!=="dark"&&v!=="system")v="${DEFAULT_THEME}";apply(v);if(m&&m.addEventListener)m.addEventListener("change",function(){if(d.getAttribute("data-theme-choice")==="system")apply("system")});window.dclSetTheme=function(c){try{localStorage.setItem(k,c)}catch(e){}apply(c)};})();</script>`;

/** Sezioni del percorso di navigazione (Breadcrumbs.tsx del prototipo). */
const TRAIL = [
  { prefix: "/catalogo", trail: [["Esplora", "/esplora"]] },
  { prefix: "/dataset/", trail: [["Esplora", "/esplora"], ["Catalogo dataset", "/catalogo"]] },
  { prefix: "/schede/", trail: [["Esplora", "/esplora"], ["Schede dataset", "/schede/"]] },
  { prefix: "/temi/", trail: [["Esplora", "/esplora"]] },
  { prefix: "/cross-views/", trail: [["Esplora", "/esplora"]] },
  { prefix: "/progetti/", trail: [["Progetti", "/progetti/"]] },
  { prefix: "/metodo/documentazione/", trail: [["Metodo", "/metodo/"], ["Documentazione tecnica", "/metodo/documentazione/"]] },
  { prefix: "/metodo/", trail: [["Metodo", "/metodo/"]] },
];

/** Percorso: Home › sezioni › pagina corrente. Vuoto sulla homepage. */
export function breadcrumbItems(path, title) {
  const p = normalizeShellPath(path);
  if (p === "/") return [];
  const items = [["Home", "/"]];
  const rule = TRAIL.find((r) => p.startsWith(r.prefix) || `${p}/` === r.prefix);
  for (const [label, href] of rule?.trail || []) {
    if (normalizeShellPath(href) !== p && href !== p) items.push([label, href]);
  }
  items.push([title || p, null]);
  return items;
}

export function renderBreadcrumbs(path, title) {
  const items = breadcrumbItems(path, title);
  if (!items.length) return "";
  const lis = items.map(([label, href], i) => {
    const sep = i > 0 ? icon("chevron-right", "dcl-icon dcl-bc-sep") : "";
    const body = href ? `<a class="dcl-bc-link" href="${escapeHtml(href)}">${escapeHtml(label)}</a>` : `<span class="dcl-bc-current" aria-current="page">${escapeHtml(label)}</span>`;
    return `<li class="dcl-bc-item">${sep}${body}</li>`;
  }).join("");
  return `<div class="dcl-breadcrumbs" data-dcl-breadcrumbs><div class="dcl-container"><nav aria-label="Percorso di navigazione"><ol>${lis}</ol></nav></div></div>`;
}

/**
 * Cornice di pagina (scripts/frames.mjs): testata del prototipo e colonna
 * laterale attorno al contenuto esistente. Lo script la monta attorno al
 * contenuto di Framework senza spostarne grafici e filtri.
 */
export function renderFrameBand(frame) {
  if (!frame) return "";
  const top = frame.badge || frame.eyebrow
    ? `<div class="dcl-pagehead-top${frame.badge && !frame.eyebrow ? " is-end" : ""}">${frame.eyebrow ? `<div class="dcl-eyebrow-text">${escapeHtml(frame.eyebrow)}</div>` : ""}${frame.badge ? `<span class="dcl-badge is-icon">${icon("database")}<span>${escapeHtml(frame.badge)}</span></span>` : ""}</div>`
    : "";
  const meta = frame.meta?.length
    ? `<div class="dcl-frame-meta">${frame.meta.map((m, i) => `${i ? '<span class="dcl-frame-dot" aria-hidden="true">·</span>' : ""}<span class="${i === 0 ? "is-accent" : i === frame.meta.length - 1 ? "is-strong" : ""}">${escapeHtml(m)}</span>`).join("")}</div>`
    : "";
  const tags = frame.tags?.length ? `<div class="dcl-frame-tags">${frame.tags.map((t) => `<span>#${escapeHtml(t)}</span>`).join("")}</div>` : "";
  const notice = frame.notice
    ? `<div class="dcl-frame-notice" data-dcl-frame-notice>${icon("triangle-alert")}<div><div class="dcl-frame-notice-title">${escapeHtml(frame.notice.title)}</div><p>${escapeHtml(frame.notice.text)}</p></div></div>`
    : "";
  return [
    `<div data-dcl-frame-band${frame.prose ? ' data-dcl-prose' : ""}>`,
    `<section class="dcl-pagehead dcl-page"><div class="dcl-container dcl-pagehead-inner">`,
    top,
    `<div class="dcl-frame-head">${meta}<h1 class="dcl-h1">${escapeHtml(frame.title)}</h1>${frame.lead ? `<p class="dcl-lead">${escapeHtml(frame.lead)}</p>` : ""}${tags}</div>`,
    `</div></section>`,
    notice,
    `</div>`,
  ].join("");
}

export function renderFrameAside(frame) {
  if (!frame?.aside) return "";
  const a = frame.aside;
  const card = (title, body) => `<div class="dcl-aside-card"><div class="dcl-aside-title">${escapeHtml(title)}</div>${body}</div>`;
  const parts = [];
  if (a.pending) parts.push(`<div class="dcl-aside-card is-pending"><div class="dcl-aside-title">${escapeHtml(a.pending.title)}</div><p class="dcl-aside-text">${escapeHtml(a.pending.text)}</p></div>`);
  if (a.toc) parts.push(`<nav class="dcl-aside-card" aria-label="Indice della pagina"><div class="dcl-aside-title">In questa pagina</div><ul class="dcl-toc" data-dcl-toc></ul></nav>`);
  if (a.metadata) parts.push(`<div class="dcl-aside-card"><h2 class="dcl-aside-h">Scheda metadati</h2><dl class="dcl-meta-list">${a.metadata.map(([k, v, mono]) => `<div><dt>${escapeHtml(k)}</dt><dd${mono ? ' class="is-mono"' : ""}>${escapeHtml(v)}</dd></div>`).join("")}</dl></div>`);
  if (a.links?.length) parts.push(card("Collegamenti", `<div class="dcl-aside-links">${a.links.map(([t, u]) => `<a class="dcl-aside-link" href="${escapeHtml(u)}"><span>${escapeHtml(t)}</span>${icon("arrow-right")}</a>`).join("")}</div>`));
  if (a.list) parts.push(`<div class="dcl-aside-card"><h2 class="dcl-aside-h">${escapeHtml(a.list.title)}</h2><div class="dcl-aside-links">${a.list.items.map((it) => `<a class="dcl-rel" href="${escapeHtml(it.href)}"><span class="dcl-rel-text"><span class="dcl-rel-name">${escapeHtml(it.title)}</span><span class="dcl-rel-sub">${escapeHtml(it.sub)}</span></span>${icon("arrow-right")}</a>`).join("")}</div></div>`);
  if (a.related?.length) parts.push(card("Approfondimenti collegati", `<div class="dcl-aside-links">${a.related.map(([t, u]) => `<a class="dcl-aside-link" href="${escapeHtml(u)}"><span>${escapeHtml(t)}</span>${icon("arrow-right")}</a>`).join("")}</div>`));
  return `<aside class="dcl-inst-aside dcl-page" data-dcl-frame-aside>${parts.join("")}</aside>`;
}

/**
 * Titolo della cornice: per i dataset vale il titolo della pagina (quello
 * curato nel Markdown), per le pagine dinamiche con titolo generico quello
 * dei metadati.
 */
const GENERIC_TITLES = new Set(["", "Tema", "Scheda dataset"]);
export function frameTitle(frame, pageTitle = "") {
  if (!frame) return pageTitle;
  if (frame.kind === "dataset" && !GENERIC_TITLES.has(String(pageTitle).trim())) return pageTitle;
  return frame.title || pageTitle;
}

/** Header completo della shell (va nel `header` di Framework). */
export function renderShellHeader({ path = "/", title = "", frame = null } = {}) {
  return [
    // Il tema sta in testa all'header e non nell'`head` di Framework: molte
    // pagine ridefiniscono `head` nel front matter e lo perderebbero.
    THEME_SCRIPT,
    `<div class="dcl-shell">`,
    TEMPLATE_PAGES.includes(normalizeShellPath(path)) ? `<a class="dcl-skip" href="#${MAIN_ANCHOR}">${TEXT.skipLink}</a>` : "",
    utilityBar(path),
    mainBar(path),
    searchPanel(),
    mobileNav(path),
    `</div>`,
    renderBreadcrumbs(path, frameTitle(frame, title)),
    renderFrameBand(frame && { ...frame, title: frameTitle(frame, title) }),
  ].join("");
}

/** Footer istituzionale (fascia scura a tutta larghezza), come nel prototipo. */
/**
 * Riga dello snapshot dei dati nel footer (U-02, SNAPSHOTS.md §6.5): SHA breve
 * del commit di `snapshots` pubblicato, con il link al commit. Solo nel build
 * da snapshot; il percorso con i loader non la mostra.
 */
export function snapshotFooterLine(snapshot) {
  const sha = String(snapshot?.sha ?? "");
  if (!/^[0-9a-f]{40}$/.test(sha)) return "";
  const href = `${OFFICIAL.githubOrg}/data-explorer/tree/${sha}`;
  return `<br><span class="dcl-foot-snapshot">${TEXT.footerSnapshot} `
    + `<a href="${href}" target="_blank" rel="noopener noreferrer" title="${sha}" aria-label="${TEXT.footerSnapshot} ${sha.slice(0, 7)} (si apre in una nuova scheda)">${sha.slice(0, 7)}</a></span>`;
}

export function renderShellFooter({ path = "/", updatedAt = "", searchItems = null, assistantPreview = false, frame = null, snapshot = null } = {}) {
  const columns = FOOTER_COLUMNS.map(({ title, items, mono }) => {
    const links = items
      .map((id) => `<li>${routeLink(id, path, `dcl-foot-link${id === "labOps" ? " is-strong" : ""}`)}</li>`)
      .join("");
    return `<div class="dcl-foot-col"><div class="dcl-foot-title">${escapeHtml(title)}</div><ul${mono ? ' class="is-mono"' : ""}>${links}</ul></div>`;
  }).join("");
  const meta = updatedAt ? `${TEXT.footerMeta} ${escapeHtml(updatedAt)} · ${TEXT.footerOpenNote}` : TEXT.footerOpenNote;
  return [
    renderFrameAside(frame),
    `<div class="dcl-footer">`,
    `<div class="dcl-foot-motif" aria-hidden="true">${brandMark(172)}</div>`,
    `<div class="dcl-container dcl-foot-grid">`,
    `<div class="dcl-foot-brand">`,
    `<a class="dcl-foot-lockup" href="/">${brandLockup("sm")}</a>`,
    `<p class="dcl-foot-tagline">${TEXT.taglineShort}</p>`,
    `<p class="dcl-foot-sub">${TEXT.footerSub}</p>`,
    `<p class="dcl-foot-meta">${meta}${snapshotFooterLine(snapshot)}</p>`,
    `</div>`,
    `<nav class="dcl-foot-cols" aria-label="Collegamenti del sito">${columns}</nav>`,
    `</div>`,
    `<div class="dcl-foot-bottom"><div class="dcl-container dcl-foot-bottom-inner">`,
    `<p class="dcl-foot-statement">${TEXT.footerStatement}</p>`,
    `<div class="dcl-foot-actions">`,
    `<a class="dcl-foot-gh" href="${OFFICIAL.githubOrg}" target="_blank" rel="noopener noreferrer" aria-label="GitHub DataCivicLab (si apre in una nuova scheda)">${GITHUB_MARK}<span>GitHub</span></a>`,
    `<span class="dcl-foot-sep" aria-hidden="true"></span>`,
    `<button type="button" class="dcl-foot-top" data-dcl-top aria-label="Torna su, all’inizio della pagina"><span>Torna su</span><span aria-hidden="true">↑</span></button>`,
    `</div>`,
    `</div></div>`,
    `</div>`,
    searchItems ? `<script type="application/json" id="dcl-search-data">${JSON.stringify(searchItems).replace(/</g, "\\u003c")}</script>` : "",
    SHELL_SCRIPT,
    assistantPreview ? `<script type="module" src="/import/assistant-preview.js"></script>` : "",
  ].join("");
}

/**
 * Footer predefinito di Framework, replicato per le pagine fuori dalla shell:
 * una funzione `footer` nel config sostituisce il default anche dove non serve.
 */
export function frameworkDefaultFooter(date = new Date()) {
  const pad = (n, l = 2) => String(n).padStart(l, "0");
  const iso = `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  const local = date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `Built with <a href="https://observablehq.com/" target="_blank">Observable</a> on <a title="${iso}">${local}</a>.`;
}
