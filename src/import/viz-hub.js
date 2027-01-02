/**
 * viz-hub.js — riquadri di Visualizzazioni trasposti da platform-prototype:
 * ChartFrame, RegionalChoroplethMapFrame, GhgDetailChart, SectorBarChart. Stessa
 * struttura, dati reali al posto di quelli dimostrativi. La mappa regionale è il
 * componente condiviso con le pagine dei dataset (`choropleth-map.js`).
 *
 * Il disegno è in funzioni pure che restituiscono HTML: le usa il page loader al
 * build e, per la mappa, il browser quando cambia l'indicatore. Nessun file da
 * caricare dopo l'apertura: geometria e valori sono già nella pagina.
 */
import { alternativaMappa, barraMappa, filtroMacroaree, metodoMappa, modelloRegioni, montaMappa, tabellaMappa, testoMappa, vistaMappa } from "./choropleth-map.js";
import { numFix } from "./format-utils.js";
import { icon } from "./icons.js";
import { dated, esc, statusBadge } from "./observatory.js";

/** Valore nel formato del prototipo («2,06 mld €») e nella lingua della pagina. */
export function vizFormat(value, format, locale = "it") {
  if (value === null || value === undefined) return "—";
  if (format === "pct") return `${numFix(value, 1, locale)}%`;
  if (format === "index") return numFix(value, 3, locale);
  if (format === "mt") return numFix(value, 1, locale);
  if (Math.abs(value) < 1e6) return `${numFix(value, 0, locale)} €`;
  if (Math.abs(value) >= 1e9) return `${numFix(value / 1e9, 2, locale)} ${locale === "it" ? "mld €" : "bn €"}`;
  return `${numFix(value / 1e6, 1, locale)} ${locale === "it" ? "mln €" : "M €"}`;
}

// ── ChartFrame ─────────────────────────────────────────────────────────────

export const frameHead = (T, { title, subtitle = "", real = false, date, partial = false }, locale) =>
  `<div><figcaption>${title}</figcaption>${subtitle ? `<p>${subtitle}</p>` : ""}</div><div class="dcl-frame-status">${real ? `<span class="dcl-real-badge"><span aria-hidden="true"></span>${T.realBadge}</span>` : ""}${date ? statusBadge(partial ? "YELLOW" : "GREEN", locale, { label: partial ? T.partial : T.updated, date }) : ""}</div>`;

/** Stesso significato del resto del sito: assente o dichiarata, mai verificata. */
const licenceText = (T, licence) => licence ? `${esc(licence)} (${T.licenceDeclared})` : T.licencePending;

export const frameFoot = (T, { source, licence = null, date, unit = "" }) =>
  `<div><span>${T.source}: <strong>${source}</strong></span><span aria-hidden="true">·</span><span>${T.licence}: <strong${licence ? "" : ' class="is-pending"'}>${licenceText(T, licence)}</strong></span>${date ? `<span aria-hidden="true">·</span><span class="dcl-mono">${T.updatedShort} ${dated(date)}</span>` : ""}</div>${unit ? `<span class="dcl-mono">${T.unit}: ${unit}</span>` : ""}`;

export const textAlt = (T, text) => `<div class="dcl-textalt"><strong>${T.textAlternative}:</strong> ${text}</div>`;

export const viewToggle = (T, first, label) => `<div class="dcl-views" role="group" aria-label="${esc(label ?? T.viewsOf)}"><button type="button" value="chart" aria-pressed="true">${first}</button><button type="button" value="table" aria-pressed="false">${T.table}</button></div>`;

// ── Mappa regionale ────────────────────────────────────────────────────────

const one = (v) => Number(v.toFixed(1));

/** Modello e opzioni del componente condiviso per un indicatore. */
function regional(T, ind, paths, locale) {
  const t = T.indicators[ind.id];
  const rounded = (v) => ind.format === "euro" && v >= 1e6;
  return {
    t,
    model: modelloRegioni(new Map(Object.entries(ind.values))),
    options: {
      id: "dcl-viz-regional-map", locale, tracciati: paths,
      formato: (v) => vizFormat(v, ind.format, locale),
      esatto: (v) => (rounded(v) ? `${numFix(v, 0, locale)} €` : ""),
      misura: t.label, unita: t.shortUnit, periodo: String(ind.year), fonte: t.source, titolo: `${t.label}, ${ind.year}`,
    },
  };
}

function method(T, ind, t, locale) {
  const source = t.url ? `<a href="${t.url}" target="_blank" rel="noopener noreferrer">${t.source}${icon("external-link")}</a>` : t.source;
  return metodoMappa({
    fonte: source,
    pipeline: `${ind.repo ? `${esc(ind.repo)} · ` : ""}${ind.link}`,
    licenza: ind.licence ? licenceText(T, ind.licence) : `<span class="is-pending">${licenceText(T)}</span>`,
    periodo: `${ind.year} · ${T.updated.toLowerCase()} ${dated(ind.date)}`,
    copertura: t.coverage,
    geometria: T.geometryText,
  }, [t.note], locale);
}

/** Le parti del riquadro che cambiano con l'indicatore. */
export function regionalParts(T, ind, paths, locale) {
  const { t, model, options } = regional(T, ind, paths, locale);
  const partial = model.coperte < model.totale;
  const M = testoMappa(locale);
  const extended = { ...options, unita: t.unit };
  return {
    head: frameHead(T, { title: t.label, subtitle: t.subtitle(ind.year), real: true, date: ind.date, partial }, locale),
    body: `<div class="dcl-viz-metabar">${barraMappa(model, extended)}${viewToggle(T, T.map, T.mapOrTable)}</div>${filtroMacroaree(model, options)}<div data-dcl-view="chart">${vistaMappa(model, options)}</div><div data-dcl-view="table" hidden>${tabellaMappa(model, options)}</div>${method(T, ind, t, locale)}`,
    banner: partial ? `<div class="dcl-obs-banner" role="note">${icon("triangle-alert")}<div><strong>${T.partialTitle}</strong><p>${t.partial ?? `${M.copertura}: ${model.coperte}/${model.totale} ${M.regioni}`}</p></div></div>` : "",
    alt: textAlt(T, alternativaMappa(model, extended)),
    foot: frameFoot(T, { source: t.source, licence: ind.licence, date: ind.date, unit: t.unit }),
  };
}

/** Selettore, mappa e tabella nel browser. `text`: le funzioni di testo della lingua. */
export function mountRegional(root, { T, indicators, locale = "it", onRender = () => {} }) {
  if (!root) return;
  const slot = (name) => root.querySelector(`[data-slot="${name}"]`);
  // La geometria è già nella pagina: si rilegge da lì, non si scarica due volte.
  const paths = Object.fromEntries([...root.querySelectorAll("path[data-area]")].map((p) => [p.dataset.area, p.getAttribute("d")]));
  const buttons = [...root.querySelectorAll("[data-dcl-choice] button")];
  const pressed = (selector) => root.querySelector(`${selector}[aria-pressed="true"]`);
  let detach = () => {};

  // Macroarea e vista scelte restano quando cambia l'indicatore, come nel prototipo.
  const wire = (ind, area = "", view = "chart") => {
    const body = slot("body");
    body.querySelectorAll(".dcl-map-filter button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.gruppo === area)));
    const { model, options } = regional(T, ind, paths, locale);
    detach();
    detach = montaMappa(body, model, options).stacca;
    const views = [...body.querySelectorAll(".dcl-views button")];
    const show = (id) => {
      views.forEach((b) => b.setAttribute("aria-pressed", String(b.value === id)));
      body.querySelectorAll("[data-dcl-view]").forEach((v) => { v.hidden = v.dataset.dclView !== id; });
    };
    views.forEach((b) => b.addEventListener("click", () => show(b.value)));
    show(view);
    onRender(root);
  };
  buttons.forEach((b) => b.addEventListener("click", () => {
    const area = pressed(".dcl-map-filter button")?.dataset.gruppo;
    const view = pressed(".dcl-views button")?.value;
    buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const ind = indicators.find((i) => i.id === b.value);
    for (const [name, html] of Object.entries(regionalParts(T, ind, paths, locale))) slot(name).innerHTML = html;
    wire(ind, area, view);
  }));
  wire(indicators[0]);
}

// ── Serie storica ──────────────────────────────────────────────────────────

/**
 * Scostamenti verticali perché le etichette di fine linea non si coprano: le
 * etichette vicine formano un gruppo, distanziato di `gap` e centrato sulle
 * posizioni originali.
 */
export function spreadLabels(positions, gap = 14) {
  const order = positions.map((y, i) => ({ y, i })).sort((p, q) => p.y - q.y);
  const groups = [];
  order.forEach(({ y }, k) => {
    groups.push({ sum: y - k * gap, n: 1 });
    while (groups.length > 1 && groups.at(-1).sum / groups.at(-1).n < groups.at(-2).sum / groups.at(-2).n) {
      const last = groups.pop();
      groups.at(-1).sum += last.sum;
      groups.at(-1).n += last.n;
    }
  });
  const at = groups.flatMap((g) => Array(g.n).fill(g.sum / g.n)).map((v, k) => v + k * gap);
  const out = [];
  order.forEach(({ y, i }, k) => { out[i] = at[k] - y; });
  return out;
}

// Serie mostrate per ogni scelta: come GhgDetailChart.
const SHOWN = {
  settori: ["trasporti", "industrie_energetiche", "residenziale_e_servizi", "industrie_manifatturiere"],
  totale: ["totale", "trasporti", "industrie_energetiche"],
};
// Tratto delle serie secondarie: nel prototipo la quarta è più chiara, ma sotto
// il contrasto 3:1; qui si distingue per il punteggiato.
const MUTED = { trasporti: [1, ""], industrie_energetiche: [1, ""], residenziale_e_servizi: [2, "4 2.5"], industrie_manifatturiere: [2, "1.5 2.5"] };

/** Serie storica con una linea in evidenza. `narrow`: stesso disegno per schermi stretti. */
export function seriesSvg(T, rows, id, locale, narrow = false) {
  const shown = id === "totale" ? SHOWN.totale : SHOWN.settori;
  const [width, height, left, right, top, bottom] = narrow ? [340, 250, 30, 108, 18, 30] : [660, 265, 44, 165, 18, 34];
  const w = width - left - right, h = height - top - bottom;
  const first = rows[0].anno, last = rows.at(-1);
  const peak = Math.max(...rows.flatMap((r) => shown.map((s) => r[s])));
  const step = peak > 250 ? 150 : 50;
  const max = Math.max(peak * 1.02, step * 3.5);
  const x = (year) => one(left + ((year - first) / (last.anno - first)) * w);
  const y = (v) => one(top + h - (v / max) * h);
  const offsets = spreadLabels(shown.map((s) => y(last[s])), 13);
  const ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const years = [first];
  for (let t = Math.ceil((first + 1) / (narrow ? 10 : 5)) * (narrow ? 10 : 5); t < last.anno - (narrow ? 5 : 2); t += narrow ? 10 : 5) years.push(t);
  years.push(last.anno);
  const fmt = (v) => vizFormat(v, "mt", locale);
  const lines = shown.map((s, i) => ({ s, i })).sort((a, b) => (a.s === id) - (b.s === id)).map(({ s, i }) => {
    const main = s === id;
    const [tone, dash] = MUTED[s] ?? [1, ""];
    const stroke = main ? "var(--dcl-accent)" : `var(--dcl-chart-muted-${tone})`;
    const d = rows.map((r, k) => `${k ? "L" : "M"}${x(r.anno)} ${y(r[s])}`).join("");
    return `<path d="${d}" fill="none" style="stroke:${stroke}" stroke-width="${main ? 2.6 : 1.5}"${!main && dash ? ` stroke-dasharray="${dash}"` : ""}></path><circle cx="${x(last.anno)}" cy="${y(last[s])}" r="${main ? 3.8 : 2.5}" style="fill:${stroke}"></circle><text x="${x(last.anno) + 9}" y="${one(y(last[s]) + 3.5 + offsets[i])}"${main ? ' class="is-main"' : ""}>${T.sectors[s][narrow ? 1 : 0]} · ${fmt(last[s])}</text>`;
  }).join("");
  const label = T.seriesAlt(T.sectors[id][0], first, fmt(rows[0][id]), last.anno, fmt(last[id]));
  return `<svg class="dcl-viz-series ${narrow ? "is-narrow" : "is-wide"}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(label)}">${ticks.map((t) => `<line class="is-grid" x1="${left}" x2="${left + w}" y1="${y(t)}" y2="${y(t)}"></line><text x="${left - 8}" y="${one(y(t) + 3.5)}" text-anchor="end">${t}</text>`).join("")}<line class="is-axis" x1="${left}" x2="${left}" y1="${top}" y2="${top + h}"></line><line class="is-axis" x1="${left}" x2="${left + w}" y1="${top + h}" y2="${top + h}"></line>${years.map((t) => `<text x="${x(t)}" y="${top + h + 18}" text-anchor="middle">${t}</text>`).join("")}${lines}</svg>`;
}

/** Scelta della serie: un pannello visibile per pulsante. */
export function mountChoice(root, onChange = () => {}) {
  if (!root) return () => undefined;
  const buttons = [...root.querySelectorAll("[data-dcl-choice] button")];
  const show = (id) => {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.value === id)));
    root.querySelectorAll("[data-dcl-panel]").forEach((p) => { p.hidden = p.dataset.dclPanel !== id; });
    onChange(id);
  };
  buttons.forEach((b) => b.addEventListener("click", () => show(b.value)));
  return () => buttons.find((b) => b.getAttribute("aria-pressed") === "true")?.value;
}

// ── Confronto tra due anni ─────────────────────────────────────────────────

const SECTOR_SLOT = { trasporti: 1, industrie_energetiche: 8, residenziale_e_servizi: 5, industrie_manifatturiere: 3 };
export const signed = (v, locale) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${numFix(Math.abs(v), 1, locale)}`;

/** Barre del primo e dell'ultimo anno per settore (SectorBarChart). */
export function sectorBars(T, rows, locale) {
  const a = rows[0], b = rows.at(-1);
  const fmt = (v) => vizFormat(v, "mt", locale);
  // Nel prototipo il fondo scala è 150: si adatta se i valori reali lo superano.
  const max = Math.max(150, ...SHOWN.settori.flatMap((s) => [a[s], b[s]]));
  const bar = (v, cls, color) => `<div class="dcl-sector-track ${cls}"><div style="width:${one((v / max) * 100)}%;background:var(${color})"></div></div>`;
  return `<div class="dcl-sector-key dcl-mono"><span><span style="background:var(--dcl-chart-muted-2)"></span>${a.anno}</span><span><span style="background:var(--dcl-accent)"></span>${b.anno}</span></div><ul class="dcl-sector">${SHOWN.settori.map((s) => `<li><div><span>${T.sectorLong[s]}</span><span class="dcl-mono">${a.anno}: ${fmt(a[s])} → ${b.anno}: <strong>${fmt(b[s])}</strong> (${signed(b[s] - a[s], locale)} Mt)</span></div>${bar(a[s], "is-first", "--dcl-chart-muted-2")}${bar(b[s], "", `--dcl-cat-${SECTOR_SLOT[s]}`)}</li>`).join("")}</ul>`;
}
