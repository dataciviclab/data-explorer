/**
 * observatory.js — componenti dell'Osservatorio fonti: matrice del radar,
 * distribuzione dei protocolli, stato e data.
 *
 * Trasposti da `RealRadarMatrix` e `ProtocolDistributionChart`
 * (`src/components/Visualizations.tsx`) e da `FreshnessIndicator`
 * (`AnalyticalBlocks.tsx`) di platform-prototype. Un solo markup: lo usano la
 * homepage (nel browser) e le pagine Osservatori e Visualizzazioni (al build).
 *
 * Dati: `osservatorio.json` (`src/data/_osservatorio.py`). Conteggi sempre
 * calcolati dalle fonti; una sezione non disponibile lo dichiara, senza valori.
 */

import { num } from "./format-utils.js";
import { localizedHref } from "./i18n/routes.js";

// `{` compreso: nel Markdown di Framework `${…}` è codice, e note e nomi vengono da fuori.
const ESC = { "{": "&#123;", "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (v) => String(v ?? "").replace(/[{&<>"']/g, (c) => ESC[c]);

export const STATUS_IDS = ["GREEN", "YELLOW", "RED"];
/** Oltre questi giorni una lettura quotidiana è «non aggiornata». */
export const MAX_AGE_DAYS = 3;

export const OBS_TEXT = {
  it: {
    title: (date) => `Osservatorio fonti · rilevazione ${date}`,
    titleCompact: (date) => `Osservatorio fonti · <span class="dcl-sr-only">rilevazione del </span>${date}`,
    detail: "Dettaglio delle fonti",
    plural: { GREEN: "Verdi", YELLOW: "Gialle", RED: "Rosse" },
    status: { GREEN: "Operativa", YELLOW: "Attenzione", RED: "Allerta" },
    notProbed: "Non rilevata",
    matrixLabel: (n) => `Stato delle ${n} fonti monitorate nel radar`,
    warnings: "Fonti in attenzione:",
    alerts: "Fonti in allerta:",
    none: "nessuna",
    persistent: (n) => (n === 1 ? "1 allerta persistente" : `${n} allerte persistenti`),
    protocolsLabel: (n) => `Distribuzione dei protocolli di ${n} fonti`,
    unknownProtocol: "non indicato",
    stale: "non aggiornato",
    unavailableTitle: "Stato delle fonti non disponibile.",
    unavailableText: "Nell'ultimo aggiornamento del sito non è stato possibile leggere il radar.",
    unavailableSheets: "Le schede delle fonti restano consultabili.",
  },
  en: {
    title: (date) => `Source observatory · checked ${date}`,
    titleCompact: (date) => `Source observatory · <span class="dcl-sr-only">checked </span>${date}`,
    detail: "Source details",
    plural: { GREEN: "Green", YELLOW: "Yellow", RED: "Red" },
    status: { GREEN: "Operational", YELLOW: "Warning", RED: "Alert" },
    notProbed: "Not checked",
    matrixLabel: (n) => `Status of the ${n} sources monitored by the radar`,
    warnings: "Sources with a warning:",
    alerts: "Sources with an alert:",
    none: "none",
    persistent: (n) => (n === 1 ? "1 persistent alert" : `${n} persistent alerts`),
    protocolsLabel: (n) => `Protocol distribution across ${n} sources`,
    unknownProtocol: "not stated",
    stale: "out of date",
    unavailableTitle: "Source status not available.",
    unavailableText: "The radar could not be read during the latest site update.",
    unavailableSheets: "Source sheets are still available.",
  },
};
const tx = (locale) => OBS_TEXT[locale] ?? OBS_TEXT.it;

// ── Calcoli ────────────────────────────────────────────────────────────────

/** Riepilogo del radar; `null` se il radar non è disponibile. */
export function radarSummary(obs) {
  if (obs?.radar?.status !== "ok") return null;
  const probed = obs.sources.filter((s) => STATUS_IDS.includes(s.status));
  const of = (id) => probed.filter((s) => s.status === id);
  return {
    date: obs.radar.probe_date,
    total: probed.length,
    GREEN: of("GREEN").length,
    YELLOW: of("YELLOW").length,
    RED: of("RED").length,
    yellow: of("YELLOW"),
    red: of("RED"),
    persistent: of("RED").filter((s) => s.red_streak >= 2).length,
  };
}

/** Protocollo mostrato: maiuscolo, o «non indicato». */
export const protocolName = (s, locale = "it") => (s.protocol ? s.protocol.toUpperCase() : tx(locale).unknownProtocol);

/** Protocolli per numero di fonti, dal più frequente. */
export function protocolCounts(sources, locale = "it") {
  const counts = new Map();
  for (const s of sources) {
    const key = protocolName(s, locale);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return [...counts].map(([protocol, count]) => ({ protocol, count })).sort((a, b) => b.count - a.count || a.protocol.localeCompare(b.protocol));
}

/** Una data `AAAA-MM-GG` più vecchia di `maxDays` giorni rispetto a `now`. */
export function isStale(day, now = new Date(), maxDays = MAX_AGE_DAYS) {
  const at = Date.parse(`${day}T00:00:00Z`);
  return !Number.isFinite(at) || (now.getTime() - at) / 86400000 >= maxDays + 1;
}

// ── Markup ─────────────────────────────────────────────────────────────────

const SHAPES = {
  GREEN: '<circle cx="5" cy="5" r="4" class="dcl-dot-ok"/>',
  YELLOW: '<polygon points="5,1 9,9 1,9" class="dcl-dot-warn"/>',
  RED: '<rect x="1.5" y="1.5" width="7" height="7" class="dcl-dot-alert"/>',
  null: '<line x1="1.5" y1="5" x2="8.5" y2="5" class="dcl-dot-none"/>',
};
/** Forma e colore insieme: lo stato non dipende dal solo colore (WCAG 1.4.1). */
export const statusShape = (status) => `<svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true" focusable="false">${SHAPES[status] ?? SHAPES.null}</svg>`;
/** Segno dentro le celle della matrice, alle misure del prototipo: cerchio da 5,4 px, triangolo da 7,2; il quadrato è in proporzione. */
const CELLS = { GREEN: [7.5, '<circle cx="5" cy="5" r="3.6" class="dcl-dot-ok"/>'], YELLOW: [9, SHAPES.YELLOW], RED: [7.5, SHAPES.RED] };
const cellShape = (status) => `<svg width="${CELLS[status][0]}" height="${CELLS[status][0]}" viewBox="0 0 10 10" aria-hidden="true" focusable="false">${CELLS[status][1]}</svg>`;

export const statusLabel = (status, locale = "it") => tx(locale).status[status] ?? tx(locale).notProbed;

/** Data con il controllo di freschezza nel browser (`markStale`). */
export const dated = (day) => `<span class="dcl-tnum" data-dcl-fresh="${esc(day)}">${esc(day)}</span>`;

/** Stato in parole con la sua forma (FreshnessIndicator). */
export function statusBadge(status, locale = "it", { label, date } = {}) {
  const cls = { GREEN: "is-ok", YELLOW: "is-warn", RED: "is-alert" }[status] ?? "is-none";
  return `<span class="dcl-fresh ${cls}">${statusShape(status)}<span>${esc(label ?? statusLabel(status, locale))}</span>${date ? `<span class="dcl-fresh-date">· ${dated(date)}</span>` : ""}</span>`;
}

export const sourceHref = (id, locale = "it") => localizedHref("source-detail", locale, { slug: id }).href;

const ids = (list, locale) => (list.length ? list.map((s) => `<code>${esc(s.id)}</code>`).join(", ") : tx(locale).none);

/** Avviso esplicito quando il radar non è disponibile. */
export const unavailable = (locale = "it", sheets = true) => `<div class="dcl-obs-pending" role="note"><strong>${tx(locale).unavailableTitle}</strong> ${tx(locale).unavailableText}${sheets ? ` ${tx(locale).unavailableSheets}` : ""}</div>`;

/**
 * Matrice del radar: una cella per fonte, collegata alla sua scheda.
 * `compact` (homepage): celle più fitte e collegamento alla pagina Osservatori.
 */
export function radarMatrix(obs, locale = "it", { compact = false } = {}) {
  const T = tx(locale);
  const sum = radarSummary(obs);
  if (!sum) return unavailable(locale, Boolean(obs?.sources?.length));
  const n = (x) => num(x, locale);
  const legend = STATUS_IDS.map((id) => `<span>${statusShape(id)}${n(sum[id])} ${T.plural[id]}</span>`).join("");
  const cells = obs.sources.filter((s) => STATUS_IDS.includes(s.status)).map((s) => {
    const label = `${s.id}: ${statusLabel(s.status, locale)}`;
    const cls = { GREEN: "", YELLOW: " is-warn", RED: " is-alert" }[s.status];
    return `<li><a class="dcl-obs-cell${cls}" href="${esc(sourceHref(s.id, locale))}" title="${esc(`${s.id}${s.protocol ? ` (${s.protocol.toUpperCase()})` : ""} — ${statusLabel(s.status, locale)}`)}" aria-label="${esc(label)}">${cellShape(s.status)}</a></li>`;
  }).join("");
  return `<div class="dcl-obs-head"><span class="dcl-obs-title">${(compact ? T.titleCompact : T.title)(dated(sum.date))}</span><div class="dcl-obs-legend">${legend}</div></div>`
    + `<ul class="dcl-obs-matrix${compact ? " is-compact" : ""}" aria-label="${esc(T.matrixLabel(n(sum.total)))}">${cells}</ul>`
    + `<div class="dcl-obs-foot"><span>${T.warnings} ${ids(sum.yellow, locale)}</span><span>${T.alerts} ${ids(sum.red, locale)}</span><span class="dcl-mono">${esc(T.persistent(sum.persistent))}</span>${compact ? `<a href="${esc(localizedHref("observatories", locale).href)}">${T.detail}</a>` : ""}</div>`;
}

// Stesse posizioni della palette categorica del prototipo.
const BAR_SLOTS = [1, 8, 3, 5, 7, 2, 4, 6];

/** Barre orizzontali con valore e quota: `[{ label, count }]` su `total`. */
export function shareBars(items, total, label, locale = "it") {
  return `<ul class="dcl-bars" aria-label="${esc(label)}">${items.map((item, i) => {
    const share = total ? Math.round((item.count / total) * 100) : 0;
    return `<li><div class="dcl-bar-head"><span class="dcl-bar-name">${esc(item.label)}</span><span><strong>${num(item.count, locale)}</strong> / ${num(total, locale)} (${share}%)</span></div><div class="dcl-bar-track"><div class="dcl-bar-fill" style="width:${Math.max(share, 1)}%;background:var(--dcl-cat-${BAR_SLOTS[i % BAR_SLOTS.length]})"></div></div></li>`;
  }).join("")}</ul>`;
}

export function protocolBars(sources, locale = "it") {
  const items = protocolCounts(sources, locale).map((p) => ({ label: p.protocol, count: p.count }));
  return shareBars(items, sources.length, tx(locale).protocolsLabel(num(sources.length, locale)), locale);
}

// ── Comportamenti nel browser ──────────────────────────────────────────────

/** Aggiunge «non aggiornato» alle date troppo vecchie nel momento della visita. */
export function markStale(root, locale = "it", now = new Date()) {
  root?.querySelectorAll("[data-dcl-fresh]").forEach((el) => {
    if (el.querySelector(".dcl-stale") || !isStale(el.dataset.dclFresh, now)) return;
    const tag = el.ownerDocument.createElement("span");
    tag.className = "dcl-stale";
    tag.textContent = ` (${tx(locale).stale})`;
    el.append(tag);
  });
}

/**
 * Filtri a pulsanti su elementi già nella pagina: ogni gruppo
 * `[data-dcl-filter="<chiave>"]` confronta il valore premuto con
 * `data-<chiave>` degli elementi (più valori separati da spazio).
 */
export function mountFilters(root, countText) {
  if (!root) return;
  const items = [...root.querySelectorAll("[data-dcl-item]")];
  const state = {};
  const count = root.querySelector("[data-dcl-count]");
  const empty = root.querySelector("[data-dcl-empty]");
  const apply = () => {
    let shown = 0;
    for (const el of items) {
      const ok = Object.entries(state).every(([k, v]) => v === "all" || (el.dataset[k] || "").split(" ").includes(v));
      el.hidden = !ok;
      if (ok) shown += 1;
    }
    if (count) count.textContent = countText(shown, items.length);
    if (empty) empty.hidden = shown > 0;
  };
  root.querySelectorAll("[data-dcl-filter]").forEach((group) => {
    const key = group.dataset.dclFilter;
    state[key] = "all";
    const buttons = [...group.querySelectorAll("button")];
    buttons.forEach((b) => b.addEventListener("click", () => {
      state[key] = b.value;
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      apply();
    }));
  });
  apply();
}

/** Alternanza grafico/tabella di un riquadro (`[data-dcl-views]`). */
export function mountViews(root) {
  root?.querySelectorAll("[data-dcl-views]").forEach((box) => {
    const buttons = [...box.querySelectorAll(".dcl-views button[value]")];
    const show = (v) => {
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.value === v)));
      box.querySelectorAll("[data-dcl-view]").forEach((p) => { p.hidden = p.dataset.dclView !== v; });
    };
    buttons.forEach((b) => b.addEventListener("click", () => show(b.value)));
    show("chart");
  });
}
