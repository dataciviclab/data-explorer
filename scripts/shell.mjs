/**
 * shell.mjs — markup della shell unica (U-03, platform-prototype#9).
 *
 * Solo struttura: header con navigazione, menu mobile, selettore lingua,
 * footer, skip link e "Torna su". Colori, font e spaziature arrivano dai token
 * (U-01): qui nessun valore, solo classi che `src/shell.css` mappa su variabili.
 *
 * R-07: la shell si verifica su una sola pagina reale prima di estenderla.
 * Per questo `SHELL_PATHS` contiene solo la homepage; le altre pagine tengono
 * l'header attuale e il footer di Framework finché la verifica non è chiusa.
 *
 * Il modulo è puro (stringhe in, stringhe out): lo usa generate-config.mjs e lo
 * testano i test senza fare build.
 */

/** Pagine su cui la shell è attiva (path di Framework, senza estensione). */
export const SHELL_PATHS = ["/"];

/**
 * Selettore tema Sistema/Chiaro/Scuro (R-05). Spento finché U-01 non espone i
 * token sotto `[data-theme]`: oggi `style.css` cambia tema solo con
 * `prefers-color-scheme`, quindi un selettore acceso non avrebbe effetto.
 */
export const THEME_TOGGLE = false;

/** Lingue: l'inglese compare come link solo quando esiste la pagina (U-05). */
export const LOCALES = [
  { code: "it", label: "IT", name: "Italiano" },
  { code: "en", label: "EN", name: "English" },
];

/**
 * Navigazione principale, ordinata come nel prototipo (Esplora, Progetti,
 * Metodo, Collaborazioni, Il Lab). Solo route che esistono già su main:
 * "Osservatori" del prototipo non ha ancora una pagina e resta fuori.
 */
export const NAV = [
  { href: "/#temi", label: "Esplora", match: ["/temi", "/dataset", "/schede"] },
  { href: "/progetti/", label: "Progetti", match: ["/progetti"] },
  { href: "/metodo/", label: "Metodo", match: ["/metodo"] },
  { href: "/collaborazioni", label: "Collaborazioni", match: ["/collaborazioni"] },
];

/** Sottomenu "Il Lab" (nel prototipo: menu a tendina). */
export const LAB_MENU = [
  { href: "/chi-siamo", label: "Chi siamo", match: ["/chi-siamo"] },
  { href: "/community", label: "Community", match: ["/community"] },
  { href: "/contatti", label: "Contatti", match: ["/contatti"] },
];

/** Invito all'azione del prototipo: apre una domanda nelle Discussions. */
export const CTA = {
  href: "https://github.com/orgs/dataciviclab/discussions/new?category=Domanda",
  label: "Proponi una domanda",
};

export const GITHUB = { href: "https://github.com/dataciviclab", label: "DataCivicLab su GitHub" };

/**
 * Ricerca globale nell'header, come nel prototipo (R-08).
 *
 * U-03 predispone solo il punto d'ingresso; la ricerca vera (indice unico su
 * pagine, dataset, fonti e progetti, pannello con risultati) è U-07
 * (platform-prototype#13). Fino ad allora il pulsante fa da ponte verso la
 * ricerca che esiste già sulla homepage: il campo "Cerca" del catalogo in
 * "Tutti i dataset". Funziona anche senza JavaScript (è un link); con
 * JavaScript porta anche il focus nel campo.
 *
 * Per U-07 basta cambiare `mode` e collegare il pannello: markup, posizione e
 * stile del pulsante restano.
 */
export const SEARCH = {
  label: "Ricerca globale",
  mode: "bridge",
  href: "/#tutti-i-dataset",
  target: "#observablehq-main input[type=search]",
};

const SEARCH_ICON = '<svg class="dcl-search-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5 14 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

/** Pulsante della ricerca globale (punto d'ingresso, vedi SEARCH). */
export function renderSearchTrigger() {
  return `<a class="dcl-search" href="${escapeHtml(SEARCH.href)}" data-dcl-search="${SEARCH.mode}">${SEARCH_ICON}<span>${escapeHtml(SEARCH.label)}</span></a>`;
}

/**
 * Ponte temporaneo: dopo il salto al catalogo mette il focus nel campo di
 * ricerca. Solo inline e senza dipendenze; sparisce con U-07.
 */
export const SEARCH_BRIDGE_SCRIPT = `<script>document.addEventListener("click",function(e){var a=e.target.closest&&e.target.closest('[data-dcl-search="bridge"]');if(!a)return;var i=document.querySelector(${JSON.stringify(SEARCH.target)});if(!i)return;e.preventDefault();i.scrollIntoView({block:"center"});i.focus({preventScroll:true});history.replaceState(null,"",a.getAttribute("href"))});</script>`;

/**
 * Colonne del footer, con i titoli del prototipo. Link esterni: quelli del
 * sito live, come in U-04. "Osservatori", "Visualizzazioni" e "Lab Ops" del
 * prototipo non hanno ancora una pagina e restano fuori.
 */
export const FOOTER_COLUMNS = [
  {
    title: "Piattaforma",
    links: [
      { href: "/#temi", label: "Esplora" },
      { href: "/#tutti-i-dataset", label: "Catalogo dataset" },
      { href: "/schede/", label: "Schede dataset" },
      { href: "/progetti/", label: "Progetti" },
    ],
  },
  {
    title: "Partecipa e collabora",
    links: [
      { href: "/collaborazioni", label: "Collaborazioni" },
      { href: "/community", label: "Community" },
      { href: "/metodo/", label: "Metodo" },
      { href: "/chi-siamo", label: "Chi siamo" },
      { href: "/contatti", label: "Contatti" },
    ],
  },
  {
    title: "Area tecnica e canali",
    links: [
      { href: "/metodo/documentazione/come-contribuire", label: "Documentazione tecnica" },
      { href: "https://github.com/orgs/dataciviclab/discussions", label: "Discussioni su GitHub", external: true },
      { href: "https://discord.gg/rAHpuTrYK3", label: "Discord", external: true },
      { href: "https://www.linkedin.com/company/dataciviclab/", label: "LinkedIn", external: true },
    ],
  },
];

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
  return SHELL_PATHS.includes(normalizeShellPath(path));
}

function isActive(item, path) {
  const p = normalizeShellPath(path);
  return item.match.some((m) => p === m || p.startsWith(`${m}/`));
}

function navLink(item, path, cls) {
  const current = isActive(item, path) ? ' aria-current="page"' : "";
  return `<a class="${cls}" href="${escapeHtml(item.href)}"${current}>${escapeHtml(item.label)}</a>`;
}

/**
 * Selettore lingua. `alternates` mappa codice lingua → URL della stessa pagina
 * in quella lingua; una lingua senza URL resta testo non attivo, non un link
 * rotto.
 */
export function renderLangSwitch({ lang = "it", alternates = {} } = {}) {
  const items = LOCALES.map(({ code, label, name }) => {
    if (code === lang) {
      return `<span class="dcl-lang-item" aria-current="true" lang="${code}" title="${escapeHtml(name)}">${label}</span>`;
    }
    const href = alternates[code];
    if (!href) {
      return `<span class="dcl-lang-item dcl-lang-off" lang="${code}" title="${escapeHtml(name)}: non ancora disponibile">${label}</span>`;
    }
    return `<a class="dcl-lang-item" href="${escapeHtml(href)}" hreflang="${code}" lang="${code}" title="${escapeHtml(name)}">${label}</a>`;
  });
  return `<div class="dcl-lang" role="group" aria-label="Lingua">${items.join('<span class="dcl-lang-sep" aria-hidden="true">/</span>')}</div>`;
}

/** Selettore tema: tre pulsanti con aria-pressed, gestiti da THEME_SCRIPT. */
export function renderThemeToggle() {
  const options = [
    ["system", "Sistema"],
    ["light", "Chiaro"],
    ["dark", "Scuro"],
  ];
  const buttons = options
    .map(([id, label]) => `<button type="button" class="dcl-theme-btn" data-theme-choice="${id}" aria-pressed="false">${label}</button>`)
    .join("");
  return `<div class="dcl-theme" role="group" aria-label="Tema">${buttons}</div>`;
}

/**
 * Script del tema per l'`head`: applica la scelta salvata prima del paint.
 *
 * Primo accesso = "Sistema", come nel prototipo (decisione di Matteo,
 * 2026-12-03). R-05 chiede invece "chiaro al primo accesso": la divergenza
 * è dichiarata in platform-prototype#9 e va riallineata con il team prima del
 * merge (cambia solo DEFAULT_THEME).
 */
export const DEFAULT_THEME = "system";
export const THEME_SCRIPT = `<script>(function(){var k="dcl-theme",d=document.documentElement,v;try{v=localStorage.getItem(k)}catch(e){}if(v!=="light"&&v!=="dark"&&v!=="system")v="${DEFAULT_THEME}";d.dataset.theme=v;document.addEventListener("click",function(e){var b=e.target.closest&&e.target.closest("[data-theme-choice]");if(!b)return;var c=b.getAttribute("data-theme-choice");d.dataset.theme=c;try{localStorage.setItem(k,c)}catch(e){}sync()});function sync(){var t=d.dataset.theme;document.querySelectorAll("[data-theme-choice]").forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-theme-choice")===t))})}document.addEventListener("DOMContentLoaded",sync)})();</script>`;

/**
 * Header della shell, su due livelli come nel prototipo: barra di servizio
 * (lingua, tema, GitHub) e barra principale (marchio, navigazione, invito
 * all'azione, menu mobile). `symbol` è l'SVG del marchio (copia dichiarata da
 * lab-ops), già ripulito dei commenti.
 */
export function renderShellHeader({ path = "/", symbol = "", lang = "it", alternates = {} } = {}) {
  const labActive = LAB_MENU.some((item) => isActive(item, path));
  const labLinks = LAB_MENU.map((item) => `<li>${navLink(item, path, "dcl-menu-link")}</li>`).join("");
  const desktopNav = [
    ...NAV.map((item) => navLink(item, path, "dcl-nav-link")),
    `<details class="dcl-lab"><summary class="dcl-nav-link"${labActive ? ' data-active="true"' : ""}>Il Lab</summary>`,
    `<ul class="dcl-menu-panel">${labLinks}</ul></details>`,
  ].join("");
  const mobileNav = [
    ...[...NAV, ...LAB_MENU].map((item) => `<li>${navLink(item, path, "dcl-menu-link")}</li>`),
    `<li class="dcl-menu-cta"><a class="dcl-menu-link" href="${escapeHtml(CTA.href)}" rel="noopener">${escapeHtml(CTA.label)}</a></li>`,
  ].join("");
  const theme = THEME_TOGGLE ? renderThemeToggle() : "";
  return [
    `<div class="dcl-shell">`,
    `<a class="dcl-skip" href="#observablehq-main">Vai al contenuto</a>`,
    `<div class="dcl-utility">`,
    renderSearchTrigger(),
    `<span class="dcl-utility-sep" aria-hidden="true"></span>`,
    renderLangSwitch({ lang, alternates }),
    theme,
    `<a class="dcl-utility-link" href="${GITHUB.href}" rel="noopener">GitHub</a>`,
    `</div>`,
    `<div class="dcl-bar">`,
    `<a class="dcl-brand" href="/" aria-label="DataCivicLab, homepage"><span class="dcl-mark" aria-hidden="true">${symbol}</span><span class="dcl-wordmark">DataCivicLab</span></a>`,
    `<nav class="dcl-nav" aria-label="Navigazione principale">${desktopNav}</nav>`,
    `<div class="dcl-tools">`,
    `<a class="dcl-cta" href="${escapeHtml(CTA.href)}" rel="noopener">${escapeHtml(CTA.label)}</a>`,
    `<details class="dcl-menu"><summary class="dcl-menu-toggle">Menu</summary>`,
    `<nav class="dcl-menu-panel" aria-label="Navigazione mobile"><ul>${mobileNav}</ul></nav>`,
    `</details>`,
    `</div>`,
    `</div>`,
    SEARCH.mode === "bridge" ? SEARCH_BRIDGE_SCRIPT : "",
    `</div>`,
  ].join("");
}

/** Footer della shell, con marchio, colonne e barra finale con "Torna su". */
export function renderShellFooter({ symbol = "" } = {}) {
  const columns = FOOTER_COLUMNS.map(({ title, links }) => {
    const items = links
      .map(({ href, label, external }) => {
        const ext = external ? ' rel="noopener"' : "";
        return `<li><a href="${escapeHtml(href)}"${ext}>${escapeHtml(label)}</a></li>`;
      })
      .join("");
    return `<div class="dcl-footer-col"><h2 class="dcl-footer-title">${escapeHtml(title)}</h2><ul>${items}</ul></div>`;
  }).join("");
  return [
    `<div class="dcl-footer">`,
    `<div class="dcl-footer-brand"><p class="dcl-footer-name"><span class="dcl-mark" aria-hidden="true">${symbol}</span>DataCivicLab</p>`,
    `<p class="dcl-footer-claim">Progetto civico open source sui dati pubblici italiani</p>`,
    `<p class="dcl-footer-sub">Laboratorio aperto: codice, metodi e dati riutilizzabili, con le licenze indicate in ogni scheda.</p></div>`,
    `<nav class="dcl-footer-nav" aria-label="Collegamenti del sito">${columns}</nav>`,
    `<div class="dcl-footer-meta"><p>DataCivicLab è un progetto civico open source.</p>`,
    `<p class="dcl-footer-meta-links"><a href="${GITHUB.href}" rel="noopener">GitHub</a><a class="dcl-backtop" href="#observablehq-main">Torna su</a></p></div>`,
    `</div>`,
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
