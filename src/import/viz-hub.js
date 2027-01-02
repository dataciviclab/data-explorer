/**
 * viz-hub.js — riquadri di Visualizzazioni trasposti da platform-prototype:
 * ChartFrame, RegionalChoroplethMapFrame e ItalyChoroplethMap, GhgDetailChart,
 * SectorBarChart. Stessa struttura, dati reali al posto di quelli dimostrativi.
 *
 * Il disegno è in funzioni pure che restituiscono HTML: le usa il page loader al
 * build e, per la mappa, il browser quando cambia l'indicatore. Nessun file da
 * caricare dopo l'apertura: geometria e valori sono già nella pagina.
 */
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

/** Proiezione del prototipo: equirettangolare, calibrata a 42°N. */
export const projectItaly = (lon, lat) => [46 + (lon - 6.6) * 24, 32 + (47.15 - lat) * 32];
const one = (v) => Number(v.toFixed(1));

const graticule = () => [46, 42, 38].map((lat) => {
  const y = one(projectItaly(6.6, lat)[1]);
  return `<line x1="36" y1="${y}" x2="41" y2="${y}"></line><text x="32" y="${one(y + 3)}" text-anchor="end">${lat}°N</text>`;
}).join("") + [8, 12, 16].map((lon) => {
  const x = one(projectItaly(lon, 47.15)[0]);
  return `<line x1="${x}" y1="19" x2="${x}" y2="25"></line><text x="${x}" y="14" text-anchor="middle">${lon}°E</text>`;
}).join("");

const fillOf = (r) => (r.bin === null ? "url(#dcl-viz-missing)" : `var(--dcl-seq-${r.color})`);
const swatch = (r) => `<span class="dcl-viz-swatch" style="background:${r.bin === null ? "var(--dcl-map-missing)" : `var(--dcl-seq-${r.color})`}" aria-hidden="true"></span>`;
/** Regioni con dato, dal valore più alto. */
const ranked = (ind) => ind.rows.filter((r) => r.value !== null).sort((a, b) => b.value - a.value);

function inspector(T, ind, row, locale) {
  if (!row) return `<span class="dcl-viz-hint">${T.inspectorHint}</span>`;
  const t = T.indicators[ind.id];
  const exact = ind.format === "euro" && row.value >= 1e6 ? `${T.exact} ${numFix(row.value, 0, locale)} €` : "";
  return `<div><span class="dcl-viz-who">${icon("map-pin")}<strong>${esc(row.name)}</strong><span class="dcl-mono">ISTAT ${row.code} · ${row.nuts2}</span></span><span class="dcl-mono"><strong>${row.value === null ? T.noData : vizFormat(row.value, ind.format, locale)}</strong>${row.rank ? ` #${row.rank}/${ind.covered}` : ""}</span></div><div class="dcl-mono"><span>${exact}</span><span>${ind.year} · ${t.source}</span></div>`;
}

/** Vista mappa: cornice con graticola e ispettore, legenda, riepilogo. */
function mapView(T, ind, paths, locale) {
  const t = T.indicators[ind.id];
  const fmt = (v) => vizFormat(v, ind.format, locale);
  const top = ranked(ind);
  const areas = ind.rows.map((r) => {
    const text = `${r.name}, ISTAT ${r.code}: ${r.value === null ? T.noData : fmt(r.value)}. ${ind.year}, ${t.source}`;
    return `<path data-code="${r.code}" data-bin="${r.bin ?? "missing"}" d="${paths[r.code]}" tabindex="0" role="button" aria-pressed="false" aria-label="${esc(text)}" style="fill:${fillOf(r)}"></path>`;
  }).join("");
  const classes = ind.bins.map((b, i) => `<button type="button" data-class="${i}"><span class="dcl-viz-swatch" style="background:var(--dcl-seq-${b.color})" aria-hidden="true"></span><span>${b.min === b.max ? fmt(b.min) : `${fmt(b.min)} – ${fmt(b.max)}`}</span><span>${b.count} ${T.regShort}</span></button>`).join("");
  const missing = ind.rows.length - ind.covered;
  const fact = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const at = (r) => `${esc(r.name)} · <strong>${fmt(r.value)}</strong>`;
  return `<div class="dcl-viz-map" data-dcl-view="chart"><div class="dcl-viz-mapbox"><svg viewBox="0 0 364 408" role="group" aria-label="${esc(T.mapLabel(t.label, ind.year, t.source))}"><defs><pattern id="dcl-viz-missing" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><rect width="6" height="6" style="fill:var(--dcl-map-missing)"></rect><line x1="0" y1="0" x2="0" y2="6" style="stroke:var(--dcl-map-missing-hatch)" stroke-width="1.4"></line></pattern></defs><g class="dcl-viz-graticule" aria-hidden="true">${graticule()}</g><g class="dcl-viz-areas">${areas}</g><path class="dcl-viz-ring" aria-hidden="true"></path></svg><div class="dcl-viz-inspector" role="status" aria-live="polite">${inspector(T, ind, null, locale)}</div></div>`
    + `<div class="dcl-viz-side"><div class="dcl-viz-legend"><div><strong>${T.legend(ind.bins.length)}</strong><span class="dcl-mono">${t.shortUnit}</span></div><p class="dcl-mono">${ind.year} · ${t.source}</p><div class="dcl-viz-classes">${classes}${missing ? `<button type="button" data-class="missing" class="is-missing"><svg width="16" height="12" viewBox="0 0 16 12" aria-hidden="true"><rect x="0.5" y="0.5" width="15" height="11" rx="1.5" fill="url(#dcl-viz-missing)" style="stroke:var(--dcl-map-stroke)"></rect></svg><span>${T.noData}</span><span>${missing} ${T.regShort}</span></button>` : ""}</div></div>`
    + `<dl class="dcl-viz-facts">${fact(T.max, at(top[0]))}${fact(T.min, at(top.at(-1)))}${fact(T.covered, `${ind.covered} / ${ind.rows.length}`)}</dl></div></div>`;
}

const SORT = { code: "code", name: "name", value: "value" };
/** Righe della tabella equivalente, ordinate come chiede l'intestazione. */
export function sortRows(rows, key, dir, locale = "it") {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    if (key === "value" && (a.value === null || b.value === null)) return (a.value === null) - (b.value === null) || a.code.localeCompare(b.code);
    const cmp = key === "value" ? a.value - b.value : String(a[key]).localeCompare(String(b[key]), locale);
    return sign * cmp || a.code.localeCompare(b.code);
  });
}
const tableBody = (T, ind, key, dir, locale) => sortRows(ind.rows, key, dir, locale).map((r) => `<tr><td class="dcl-mono">${r.code}</td><th scope="row">${esc(r.name)}</th><td class="dcl-mono">${r.nuts2}</td><td class="dcl-num">${r.value === null ? T.noData : `<strong>${vizFormat(r.value, ind.format, locale)}</strong>`}</td><td class="dcl-mono">${swatch(r)}${r.rank ? `#${r.rank}` : T.noData}</td></tr>`).join("");
function tableView(T, ind, locale) {
  const t = T.indicators[ind.id];
  const head = (key, label, cls = "") => `<th scope="col"${cls ? ` class="${cls}"` : ""} aria-sort="${key === "value" ? "descending" : "none"}"><button type="button" data-sort="${SORT[key]}">${label}${icon("arrow-up-down")}</button></th>`;
  return `<div class="dcl-viz-tablebox" data-dcl-view="table" hidden tabindex="0" role="region" aria-label="${esc(`${t.label}, ${ind.year}`)}"><table class="dcl-viz-table"><thead><tr>${head("code", "ISTAT")}${head("name", T.colRegion)}<th scope="col">NUTS2</th>${head("value", `${T.colValue} (${t.shortUnit})`, "dcl-num")}<th scope="col">${T.colClass}</th></tr></thead><tbody>${tableBody(T, ind, "value", "desc", locale)}</tbody></table></div>`;
}

function method(T, ind) {
  const t = T.indicators[ind.id];
  const item = (label, value) => `<div><dt>${label}</dt><dd>${value}</dd></div>`;
  const source = t.url ? `<a href="${t.url}" target="_blank" rel="noopener noreferrer">${t.source}${icon("external-link")}</a>` : t.source;
  return `<div class="dcl-viz-method"><div class="dcl-viz-method-title">${T.method}</div><dl>${item(T.originalSource, source)}${item(T.pipeline, `<span class="dcl-mono">${ind.repo ? `${esc(ind.repo)} · ` : ""}${ind.link}</span>`)}${item(T.dataLicence, `<span class="dcl-mono ${ind.licence ? "" : "is-pending"}">${ind.licence ? "" : `${T.licence}: `}${licenceText(T, ind.licence)}</span>`)}${item(T.periodRun, `<span class="dcl-mono">${ind.year} · ${T.updated.toLowerCase()} ${dated(ind.date)}</span>`)}${item(T.coverage, t.coverage)}${item(T.geometry, T.geometryText)}</dl><div class="dcl-viz-method-note"><strong>${T.methodNote}:</strong> ${t.note}</div></div>`;
}

/** Le tre parti del riquadro che cambiano con l'indicatore. */
export function regionalParts(T, ind, paths, locale) {
  const t = T.indicators[ind.id];
  const top = ranked(ind);
  const at = (r) => `${esc(r.name)} (${vizFormat(r.value, ind.format, locale)})`;
  const partial = ind.covered < ind.rows.length;
  const meta = (label, value) => `<span><strong>${label}:</strong> ${value}</span>`;
  return {
    head: frameHead(T, { title: t.label, subtitle: t.subtitle(ind.year), real: true, date: ind.date, partial }, locale),
    body: `<div class="dcl-viz-metabar"><div class="dcl-mono">${meta(T.reference, ind.year)}<span aria-hidden="true">·</span>${meta(T.unit, t.unit)}<span aria-hidden="true">·</span>${meta(T.coverage, `${ind.covered}/${ind.rows.length} ${T.regions}`)}</div>${viewToggle(T, T.map, T.mapOrTable)}</div>${mapView(T, ind, paths, locale)}${tableView(T, ind, locale)}${method(T, ind)}`,
    banner: partial ? `<div class="dcl-obs-banner" role="note">${icon("triangle-alert")}<div><strong>${T.partialTitle}</strong><p>${t.partial}</p></div></div>` : "",
    alt: textAlt(T, T.regionalAlt(t.label, ind.year, t.unit, t.source, ind.covered, ind.rows.length, at(top[0]), at(top.at(-1)))),
    foot: frameFoot(T, { source: t.source, licence: ind.licence, date: ind.date, unit: t.unit }),
  };
}

/** Selettore, mappa e tabella nel browser. `text`: le funzioni di testo della lingua. */
export function mountRegional(root, { T, indicators, locale = "it", onRender = () => {} }) {
  if (!root) return;
  const slot = (name) => root.querySelector(`[data-slot="${name}"]`);
  // La geometria è già nella pagina: si rilegge da lì, non si scarica due volte.
  const paths = Object.fromEntries([...root.querySelectorAll("path[data-code]")].map((p) => [p.dataset.code, p.getAttribute("d")]));
  const buttons = [...root.querySelectorAll("[data-dcl-choice] button")];
  let ind = indicators[0];

  const wire = () => {
    const body = slot("body");
    const areas = [...body.querySelectorAll("path[data-code]")];
    const box = body.querySelector(".dcl-viz-inspector");
    const ring = body.querySelector(".dcl-viz-ring");
    let pinned = null;
    const inspect = (code) => {
      const row = ind.rows.find((r) => r.code === code);
      box.innerHTML = inspector(T, ind, row, locale);
      if (row) ring.setAttribute("d", paths[code]);
      else ring.removeAttribute("d");
    };
    const pin = (code) => {
      pinned = pinned === code ? null : code;
      areas.forEach((a) => a.setAttribute("aria-pressed", String(a.dataset.code === pinned)));
      inspect(pinned ?? code);
    };
    areas.forEach((a) => {
      const { code } = a.dataset;
      for (const e of ["mouseenter", "focus"]) a.addEventListener(e, () => inspect(code));
      for (const e of ["mouseleave", "blur"]) a.addEventListener(e, () => inspect(pinned));
      a.addEventListener("click", () => pin(code));
      a.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        pin(code);
      });
    });
    body.querySelectorAll("[data-class]").forEach((b) => {
      const dim = (cls) => areas.forEach((a) => a.classList.toggle("is-dim", cls !== null && a.dataset.bin !== cls));
      for (const e of ["mouseenter", "focus"]) b.addEventListener(e, () => dim(b.dataset.class));
      for (const e of ["mouseleave", "blur"]) b.addEventListener(e, () => dim(null));
    });
    const views = [...body.querySelectorAll(".dcl-views button")];
    views.forEach((b) => b.addEventListener("click", () => {
      views.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      body.querySelectorAll("[data-dcl-view]").forEach((v) => { v.hidden = v.dataset.dclView !== b.value; });
    }));
    let key = "value", dir = "desc";
    body.querySelectorAll("[data-sort]").forEach((b) => b.addEventListener("click", () => {
      dir = key === b.dataset.sort ? (dir === "asc" ? "desc" : "asc") : b.dataset.sort === "value" ? "desc" : "asc";
      key = b.dataset.sort;
      body.querySelectorAll("th[aria-sort]").forEach((th) => th.setAttribute("aria-sort", th.contains(b) ? (dir === "asc" ? "ascending" : "descending") : "none"));
      body.querySelector("tbody").innerHTML = tableBody(T, ind, key, dir, locale);
    }));
    onRender(root);
  };
  buttons.forEach((b) => b.addEventListener("click", () => {
    buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    ind = indicators.find((i) => i.id === b.value);
    for (const [name, html] of Object.entries(regionalParts(T, ind, paths, locale))) slot(name).innerHTML = html;
    wire();
  }));
  wire();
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
