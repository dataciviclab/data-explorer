/**
 * blocks.js — componenti condivisi per le schede dataset.
 *
 * Le pagine dinamiche di OF non iniettano `Inputs` né import `npm:`: qui non
 * si importa nulla. `html`, `plot`, `width` e `fmt` arrivano dalla pagina.
 *
 * Ogni blocco è dato puro nel card JSON:
 *   {type: "kpi",     items: [{label, value, format}]}
 *   {type: "series",  title, note, x_label, y_label, y_format, data: [{x,y}]}
 *   {type: "ranking", title, note, year, dimension_label, measure_label,
 *                     measure_format, data: [{label, value}]}
 */

import { normalizzaReg, buildMapLookup, indiceProvince, trovaProvincia, chiaveProvince } from "./geo-utils.js";
import { avvisoGeometria, geometria } from "./geometrie.js";
import { categorical, scheme, sequential } from "./palette.js";

// Colori dei dati dalla palette del Lab (lab-ops/standards/data-palette.md).
// L'accento di marca non è un colore di serie (lab-ops#114).
const series = (index = 0) => categorical[scheme()][index % categorical[scheme()].length];
// Seconda serie di confronto (media UE, media paese): neutro del Lab, non una
// categoria. Stessi valori di `--dcl-chart-muted-1` del prototipo nei due temi;
// oltre 3:1 sullo sfondo (WCAG 1.4.11), verificato in tests/blocks-contrast.test.mjs.
const SECONDARY_SERIES = "var(--dcl-ink-muted, var(--theme-foreground-muted))";

/**
 * Testi dei blocchi per lingua (U-05 lotto 3, B2.2). L'italiano è quello
 * pubblicato; l'inglese è stato rivisto da Matteo (G3, 16/12/2026;
 * U05_LOTTO3_B2_TESTI_EN.md §7). La pagina italiana non passa `locale`.
 */
export const BLOCK_TEXT = {
  it: {
    empty: (label) => `${label}: nessun dato disponibile.`,
    emptySuffix: ": nessun dato disponibile.",
    fallback: { bars: "Barre", series: "Serie", seriesBy: "Serie per gruppo", composition: "Composizione", map: "Mappa", ranking: "Classifica" },
    mapNoData: "nessun dato",
    rankingYear: (year) => `Anno ${year} · `,
    compositionBy: "Composizione per ",
    mapCoverage: (n, m) => `${n} regioni con dato su ${m} · `,
    mapCoverageProvince: (n, m) => `${n} province con dato su ${m}`,
    mapOutside: (elenco) => `Valori senza area sulla mappa: ${elenco}.`,
    mapLatest: " · ultimo anno disponibile",
    unsupported: "Blocco non supportato: ",
  },
  en: {
    empty: (label) => `${label}: no data available.`,
    emptySuffix: ": no data available.",
    fallback: { bars: "Bars", series: "Series", seriesBy: "Series by group", composition: "Composition", map: "Map", ranking: "Ranking" },
    mapNoData: "no data",
    rankingYear: (year) => `Year ${year} · `,
    compositionBy: "Composition by ",
    mapCoverage: (n, m) => `${n} of ${m} NUTS 3 regions with data · `,
    mapCoverageProvince: (n, m) => `${n} of ${m} provinces with data`,
    mapOutside: (elenco) => `Values without an area on the map: ${elenco}.`,
    mapLatest: " · latest available year",
    unsupported: "Unsupported block: ",
  },
};

// Testi editoriali dei blocchi con versione `<campo>_en` (build_cards.py).
const BLOCK_TEXT_FIELDS = ["title", "note", "x_label", "y_label", "secondary_label", "by_label", "dimension_label", "measure_label"];

/** Testi della lingua del blocco (impostata da `renderBlock`), italiano di default. */
const textOf = (block) => block._text || BLOCK_TEXT.it;
/** `"it"` se il campo del blocco è rimasto italiano in una pagina inglese. */
const langOf = (block, key) => (block._it && block._it.has(key) ? "it" : "");
/** Testo di un campo, con `lang` solo se è italiano dentro una pagina in un'altra lingua. */
function inLang(html, text, lang) {
  return lang && text ? html`<span lang="${lang}">${text}</span>` : text;
}

/**
 * Blocco nella lingua della pagina: `<campo>_en` dove esiste, altrimenti il
 * campo italiano, annotato in `_it` (il testo HTML lo marca `lang="it"`; nei
 * grafici SVG lo copre la nota della pagina, P2). `_values`: `lang` dei valori
 * della dimensione nelle tabelle, da `dimension_lang` del blocco (default
 * `"it"`, P2); vuoto se è già la lingua della pagina.
 */
export function localizeBlock(block, locale = "it") {
  if (!locale || locale === "it" || !BLOCK_TEXT[locale]) return block;
  const values = block.dimension_lang || "it";
  const out = { ...block, _locale: locale, _text: BLOCK_TEXT[locale], _it: new Set(), _values: values === locale ? "" : values };
  for (const key of BLOCK_TEXT_FIELDS) {
    const translated = block[`${key}_${locale}`];
    if (translated) out[key] = translated;
    else if (block[key]) out._it.add(key);
  }
  if (Array.isArray(block.items)) {
    // Etichetta KPI senza traduzione: resta italiana, marcata nella card.
    out.items = block.items.map((item) => (item[`label_${locale}`] ? { ...item, label: item[`label_${locale}`] } : { ...item, _labelLang: item.label ? "it" : "" }));
  }
  return out;
}

function sectionTitle(html, title, lang = "") {
  if (!title) return "";
  return lang ? html`<h2 lang="${lang}">${title}</h2>` : html`<h2>${title}</h2>`;
}

function note(html, text, lang = "") {
  if (!text) return "";
  return lang ? html`<p style="opacity:0.75" lang="${lang}">${text}</p>` : html`<p style="opacity:0.75">${text}</p>`;
}

/** Titolo e nota di un blocco. */
function blockHead(html, block) {
  return html`${sectionTitle(html, block.title, langOf(block, "title"))}${note(html, block.note, langOf(block, "note"))}`;
}

/** Messaggio di blocco vuoto; `lang`: lingua del titolo se è rimasto italiano in una pagina inglese. */
function emptyBlock(html, label, block = {}, lang = "") {
  if (lang) return html`<p><em>${inLang(html, label, lang)}${textOf(block).emptySuffix}</em></p>`;
  return html`<p><em>${textOf(block).empty(label)}</em></p>`;
}

/**
 * Margini orizzontali delle barre.
 *
 * Due difetti visti a 375px, invisibili al build: il nome più lungo si
 * prendeva 277px su 311 lasciando 30px alle barre, e i valori stampati dopo
 * la barra finivano fuori dall'svg («20» invece di «20.148»).
 *
 * Larghezze medie dei tick di Plot a 11px: 5,4px per carattere nelle
 * etichette della dimensione, 7,4 nei valori (spazio iniziale + cifre).
 */
export function marginiBarre({ larghezza, etichette = [], valori = [], marginLeft, marginRight }) {
  const caratteri = 5.4;
  const perValore = 7.4;
  const piuLunga = etichette.reduce((massimo, testo) => Math.max(massimo, testo.length), 0);
  const massimoValore = valori.reduce((massimo, testo) => Math.max(massimo, testo.length), 0);
  const margine =
    marginLeft ?? Math.min(280, Math.max(96, 12 + piuLunga * caratteri), larghezza * 0.4);
  const margineDestro = marginRight ?? (massimoValore ? 12 + massimoValore * perValore : 12);
  // Il grafico deve restare positivo anche sul viewport più stretto: se i due
  // margini si mangiano tutto, si rinuncia alle etichette, non alle barre.
  const caratteriY = Math.max(6, Math.floor((margine - 14) / caratteri));
  return { margine, margineDestro, caratteriY };
}

export function troncaEtichetta(testo, caratteriMax) {
  const value = String(testo);
  return value.length <= caratteriMax ? value : value.slice(0, Math.max(1, caratteriMax - 1)) + "…";
}

/**
 * `bars` — barre orizzontali ordinate, con etichetta del valore.
 *
 * Portato dal pilota `spike/blocks-pilot`, con i colori della palette: prima
 * usava `PALETTE.bar`, che dopo il merge del brand non esiste più.
 *
 * `fill`: "value" = il colore codifica la misura (scala sequenziale),
 * "category" = una tinta per categoria, assente = tinta unica.
 */
function renderBars(block, { html, plot, width, fmt }) {
  const head = blockHead(html, block);
  if (!block.data || !block.data.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.bars, block, block.title ? langOf(block, "title") : "")}`;
  }
  const xf = block.x ?? "value";
  const yf = block.y ?? "label";
  const valori = block.data.map((d) => d[xf]).filter((v) => typeof v === "number");
  const massimo = valori.length ? Math.max(...valori) : 0;
  const minimo = valori.length ? Math.min(...valori) : 0;
  // Margine sinistro dall'etichetta più lunga, ma **non oltre il 40% della
  // larghezza**: a 375px il nome più lungo («Arr. de Bruxelles-Capitale/Arr.
  // Brussel-Hoofdstad») si prendeva 277px su 311 e alle barre restavano 30px.
  // Oltre quel tetto l'etichetta si tronca (il nome intero resta nel tooltip).
  const larghezza = block.width ?? width;
  const etichette = block.data.map((d) => String(d[yf] ?? ""));
  const valoriScritti =
    block.show_value === false
      ? []
      : block.data.map((d) => String(fmt(d[xf], block.label_format ?? block.value_format)));
  const { margine, margineDestro, caratteriY } = marginiBarre({
    larghezza,
    etichette,
    valori: valoriScritti,
    marginLeft: block.margin_left,
    marginRight: block.margin_right,
  });
  const tronca = (testo) => troncaEtichetta(testo, caratteriY);
  const dominio = block.domain ?? (massimo === minimo
    ? [minimo, massimo * 1.15 || 1]
    : [Math.min(0, minimo), massimo]);
  const chart = plot.plot({
    width: larghezza,
    // Più alto dei grafici a linea: i nomi a sinistra tolgono larghezza alle barre.
    height: block.height ?? Math.round(Math.min(460, Math.max(360, larghezza * 0.58))),
    marginLeft: margine,
    marginRight: margineDestro,
    x: {
      grid: true,
      // Senza etichetta esplicita Plot scriveva «value →», che nel ranking
      // non dice niente: meglio il nome della misura.
      label: block.x_label ?? block.measure_label ?? null,
      domain: dominio,
      tickFormat: (value) => fmt(value, block.value_format),
    },
    y: { label: null, tickSize: 0, tickFormat: tronca },
    color:
      block.fill === "value" ? { range: sequential[scheme()], legend: false } : undefined,
    marks: [
      block.rule != null
        ? plot.ruleX([block.rule], { stroke: "#d95f0e", strokeDasharray: "4 4" })
        : null,
      plot.barX(block.data, {
        x: xf,
        y: yf,
        fill: block.fill === "category" ? yf : block.fill === "value" ? xf : series(0),
        sort: { y: "-x" },
        tip: true,
      }),
      block.show_value === false
        ? null
        : plot.text(block.data, {
            x: xf,
            y: yf,
            text: (d) => " " + fmt(d[xf], block.label_format ?? block.value_format),
            dx: 6,
            textAnchor: "start",
            fontSize: 11,
          }),
    ].filter(Boolean),
  });
  return html`${head}${chart}`;
}

/**
 * Anno mostrato da una KPI: quello scelto se la serie lo contiene, altrimenti
 * l'ultimo disponibile — segnalando che è un altro anno.
 */
export function annoKpi(serie, anno) {
  const anni = (serie || []).map((p) => p.x);
  if (!anni.length) return { anno: anno ?? null, disallineato: false };
  if (anno != null && anni.includes(anno)) return { anno, disallineato: false };
  return { anno: anni[anni.length - 1], disallineato: anno != null };
}

/** Aree della geometria NUTS 3 dentro l'inquadratura continentale: quelle disegnate. */
export function areeNuts3(collezione) {
  const dentro = (f) => {
    let x0 = 180, x1 = -180, y0 = 90, y1 = -90;
    const cammina = (c) =>
      Array.isArray(c[0])
        ? c.forEach(cammina)
        : ((x0 = Math.min(x0, c[0])), (x1 = Math.max(x1, c[0])), (y0 = Math.min(y0, c[1])), (y1 = Math.max(y1, c[1])));
    cammina(f.geometry.coordinates);
    return x0 >= -25 && x1 <= 40 && y0 >= 34 && y1 <= 72;
  };
  return collezione.features.filter(dentro);
}

/** Valori della mappa per codice: solo i numeri. Lo zero è un valore, l'assenza no. */
export function valoriPerCodice(rows) {
  return new Map((rows || []).filter((r) => typeof r.value === "number").map((r) => [String(r.region), r.value]));
}

/**
 * Celle di una KPI per l'anno scelto: etichetta, valore, formato, lingua
 * dell'etichetta e anno mostrato. Le usano le schede e la pagina unificata.
 */
export function celleKpi(block, anno) {
  return block.items.flatMap((item) => {
    const serie = Array.isArray(item.series) ? item.series : [];
    const { anno: sel, disallineato } = annoKpi(serie, anno);
    const punto = serie.find((p) => p.x === sel);
    const valore = punto ? punto.y : item.value;
    // Se l'anno scelto non è nella serie (una serie può fermarsi prima
    // della classifica) il valore è di un altro anno: dirlo nell'etichetta
    // invece di mostrarlo come se fosse l'anno selezionato.
    const label = disallineato ? `${item.label} · ${sel}` : item.label;
    const celle = [{ label, value: valore, format: item.format, lang: item._labelLang, anno: sel }];
    // Una variazione percentuale da una base nulla o negativa non significa
    // niente: il build aveva il guard, il render no (bug visto sulla scheda
    // demo-balance: base ~0 → «Δ −100,0%»).
    const base = serie.length ? serie[0].y : null;
    // La variazione percentuale ha senso per un livello positivo (euro,
    // persone), non per un tasso che attraversa lo zero: su demo-balance
    // «Δ −171%» descriveva un cambio di segno, non una crescita.
    const livelloPositivo = serie.every((p) => typeof p.y === "number" && p.y > 0);
    if (item.delta && serie.length > 1 && typeof base === "number" && base > 0 && livelloPositivo) {
      const delta = ((valore - base) / base) * 100;
      const arrotondato = Math.round(delta * 10) / 10;
      celle.push({ label: `Δ ${serie[0].x}→${sel}`, value: Object.is(arrotondato, -0) ? 0 : arrotondato, format: "deltaPct", anno: sel });
    }
    return celle;
  });
}

/**
 * KPI di un anno: se la scheda ha il selettore (`anno`), il valore viene dalla
 * serie del blocco e il delta si ricalcola sul punto iniziale.
 */
function renderKpi(block, { html, fmt, anno }) {
  if (!block.items.length) return emptyBlock(html, "KPI", block);
  const card = (label, value, format, lang = "") => lang
    ? html`<div class="card">
    <h3 lang="${lang}">${label}</h3>
    <span class="big">${fmt(value, format)}</span>
  </div>`
    : html`<div class="card">
    <h3>${label}</h3>
    <span class="big">${fmt(value, format)}</span>
  </div>`;
  return html`<div class="grid grid-cols-3">
    ${celleKpi(block, anno).map((c) => card(c.label, c.value, c.format, c.lang))}
  </div>`;
}

/** Altezza dei grafici per anno: cresce con la larghezza, così su desktop non sono schiacciati. */
const altezzaSerie = (width, minima) => Math.round(Math.min(420, Math.max(minima, width * 0.53)));

function renderSeries(block, { html, plot, width, fmt }) {
  const head = blockHead(html, block);
  if (block.data.length < 2) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.series, block, block.title ? langOf(block, "title") : "")}`;
  }
  const first = block.data[0].x;
  const last = block.data[block.data.length - 1].x;
  const chart = plot.plot({
    width,
    height: altezzaSerie(width, 300),
    marginLeft: block.margin_left ?? 76,
    x: { tickFormat: String, label: block.x_label },
    y: {
      grid: true,
      label: block.y_label,
      tickFormat: (value) => fmt(value, block.y_format),
    },
    marks: [
      plot.lineY(block.data, {
        x: "x",
        y: "y",
        stroke: series(0),
        strokeWidth: 2,
        tip: true,
      }),
      plot.dot(block.data, { x: "x", y: "y", fill: series(0), tip: true }),
      // Seconda linea dal mart (media UE, media paese): stesso asse, colore
      // neutro tratteggiato, così non compete con la serie principale.
      block.secondary_label && block.data.some((d) => d.s != null)
        ? plot.lineY(block.data, {
            x: "x",
            y: "s",
            stroke: SECONDARY_SERIES,
            strokeDasharray: "4 3",
            tip: true,
          })
        : null,
      plot.ruleY([0]),
    ].filter(Boolean),
  });
  const legenda =
    block.secondary_label && block.data.some((d) => d.s != null)
      ? html`<p style="opacity:0.8; font-size:0.85rem; margin:0.2rem 0 0">
          <span style="color:${series(0)}">━</span> ${inLang(html, block.y_label, langOf(block, "y_label"))}
          &nbsp;·&nbsp;
          <span style="color:${SECONDARY_SERIES}">┄</span> ${inLang(html, block.secondary_label, langOf(block, "secondary_label"))}, ${first}–${last}
        </p>`
      : html`<p style="opacity:0.7; font-size:0.9rem">${inLang(html, block.y_label, langOf(block, "y_label"))}, ${first}–${last}</p>`;
  return html`${head}${legenda}${chart}`;
}

function renderSeriesBy(block, { html, plot, width, fmt }) {
  const head = blockHead(html, block);
  const data = block.data || [];
  if (!data.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.seriesBy, block, block.title ? langOf(block, "title") : "")}`;
  }
  const groups = block.groups?.length ? block.groups : [...new Set(data.map((d) => d.group))];
  const chart = plot.plot({
    width,
    height: altezzaSerie(width, 300),
    marginLeft: block.margin_left ?? 76,
    x: { tickFormat: String, label: block.x_label },
    y: {
      grid: true,
      label: block.y_label,
      tickFormat: (value) => fmt(value, block.y_format),
    },
    color: {
      domain: groups,
      range: groups.map((_, index) => series(index)),
      label: block.dimension_label,
      legend: true,
    },
    marks: [
      plot.lineY(data, { x: "x", y: "y", stroke: "group", strokeWidth: 2, tip: true }),
      plot.dot(data, { x: "x", y: "y", fill: "group", tip: true }),
      plot.ruleY([0]),
    ],
  });
  return html`${head}${chart}`;
}

function renderComposition(block, { html, plot, width, fmt }) {
  const head = blockHead(html, block);
  if (!block.data.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.composition, block, block.title ? langOf(block, "title") : "")}`;
  }
  const chart = plot.plot({
    width,
    height: altezzaSerie(width, 340),
    x: { tickFormat: String, label: block.x_label },
    y: block.normalize
      ? {
          grid: true,
          label: block.y_label,
          // Lo stack è normalizzato a [0,1]: il dominio va detto esplicito,
          // altrimenti l'asse mostra i valori assoluti (20.000.000.000.000).
          domain: [0, 1],
          tickFormat: (value) => `${Math.round(value * 100)}%`,
        }
      : {
          grid: true,
          label: block.y_label,
          tickFormat: (value) => fmt(value, block.y_format),
        },
    color: {
      domain: block.groups || [],
      range: (block.groups || []).map((_, index) => series(index)),
      legend: true,
    },
    marks: [
      plot.barY(block.data, {
        x: "x",
        y: "y",
        fill: "group",
        // Plot 0.6 usa `offset: "normalize"`: `stack: "normalize"` viene
        // ignorato e lascia le barre (valori assoluti enormi) fuori dall'SVG.
        ...(block.normalize ? { offset: "normalize" } : {}),
      }),
    ],
  });
  return html`${head}<p style="opacity:0.7; font-size:0.9rem">${textOf(block).compositionBy}${inLang(html, block.by_label, langOf(block, "by_label"))}</p>${chart}`;
}

// Le fonti dividono spesso le due P.A. (Bolzano/Trento): il TopoJSON ha una
// sola regione, e il lookup generico scarta i nomi ambigui. Si aggregano qui.
const PA_PATTERN = /(?:BOLZANO|TRENTO|TRENTINO)/;

export function aggregateMapRows(rows, aggregation = "sum") {
  const buckets = new Map();
  for (const row of rows || []) {
    if (!row || row.region == null || row.value == null) continue;
    const key = normalizzaReg(String(row.region));
    const target = PA_PATTERN.test(key) ? "Trentino-Alto Adige" : String(row.region);
    const targetKey = normalizzaReg(target);
    const current = buckets.get(targetKey);
    if (current) {
      current.region = target;
      current.values.push(row.value);
    } else buckets.set(targetKey, { region: target, values: [row.value] });
  }
  const valueOf = (values) => {
    if (aggregation === "avg") return values.reduce((a, b) => a + b, 0) / values.length;
    if (aggregation === "median") {
      const ordered = [...values].sort((a, b) => a - b);
      const mid = Math.floor(ordered.length / 2);
      return ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2;
    }
    return values.reduce((a, b) => a + b, 0);
  };
  return [...buckets.values()].map(({ region, values }) => ({ region, value: valueOf(values) }));
}

/**
 * Avviso di copyright subito sotto legenda e mappa. Lo decide la provenienza
 * della geometria dichiarata dalla pagina (`geo.geometrie[livello]`, id di
 * `geometrie.js`), non il livello: gli stessi NUTS 3 con una geometria aperta
 * non hanno avviso.
 */
function avvisoMappa(html, block, geo, livello) {
  const testo = avvisoGeometria(geo.geometrie?.[livello], block._locale);
  return testo ? html`<p class="avviso-geometria" style="font-size:0.85rem; margin:-0.5rem 0 1rem; color:var(--theme-foreground-muted)">${testo}</p>` : "";
}

// Stile delle aree senza dato: colori neutri dei token (chiaro e scuro), mai della scala.
const SENZA_DATO = {
  fill: "var(--dcl-surface-subtle, var(--theme-background-alt))",
  stroke: "var(--dcl-ink-muted, var(--theme-foreground-muted))",
  strokeWidth: 0.5,
};

/** Voce «nessun dato» della legenda, separata dalla scala dei colori. */
function voceSenzaDato(html, block) {
  return html`<p class="legenda-senza-dato" style="display:flex; align-items:center; gap:0.4rem; font-size:0.85rem; margin:0.25rem 0; color:var(--theme-foreground-muted)"><svg width="18" height="12" aria-hidden="true"><rect x="0.5" y="0.5" width="17" height="11" style="fill:${SENZA_DATO.fill}; stroke:${SENZA_DATO.stroke}"></rect></svg>${textOf(block).mapNoData}</p>`;
}

/**
 * Mappa NUTS3: la geometria è in EPSG:4326, il join è sul **codice** (`geo`),
 * non sul nome, e l'inquadratura è continentale (Azzorre, Canarie, Madera e
 * Svalbard allargano il riquadro fino a rendere l'Europa illeggibile).
 */
function renderNuts3Map(block, { html, plot, width, fmt, geo, d3, copertura }) {
  const head = blockHead(html, block);
  if (!geo?.nuts3 || !block.data?.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.map, block, block.title ? langOf(block, "title") : "")}`;
  }
  const byCode = valoriPerCodice(block.data);
  const features = areeNuts3(geo.nuts3);
  const domain = { type: "FeatureCollection", features };
  const con = features.filter((f) => byCode.has(f.properties.id));
  const senza = features.filter((f) => !byCode.has(f.properties.id));
  // Altezza dall'aspetto reale dell'area disegnata, quasi quadrata: con un
  // riquadro largo e basso l'Europa ne occupava poco più di metà.
  const altezza = Math.round(Math.min(640, Math.max(240, width * 0.98)));
  const proiezione = d3
    ? d3.geoAzimuthalEqualArea()
        .rotate([-10, -52])
        .fitExtent([[10, 10], [width - 10, altezza - 20]], domain)
    : { type: "mercator", domain };
  const chart = plot.plot({
    width,
    height: altezza,
    // La mappa non ha un asse x/y: lasciarli attivi stampava «value →» a lato
    // del disegno, a ogni larghezza.
    x: { axis: null },
    y: { axis: null },
    projection: proiezione,
    color: {
      type: "quantile",
      n: 6,
      range: sequential[scheme()],
      legend: true,
      label: block.measure_label,
      tickFormat: (v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 1000)}k` : String(Math.round(v))),
    },
    marks: [
      // Aree senza dato: disegnate con riempimento neutro e contorno, fuori dalla
      // scala dei colori (che resta sui soli valori presenti). Lo zero è un
      // valore e ha il suo colore di scala.
      senza.length
        ? plot.geo(senza, { ...SENZA_DATO, tip: true, title: (f) => `${f.properties.na} (${f.properties.id}): ${textOf(block).mapNoData}` })
        : null,
      plot.geo(con, {
        fill: (f) => byCode.get(f.properties.id),
        stroke: "#ffffff",
        strokeWidth: 0.25,
        tip: true,
        title: (f) => `${f.properties.na} (${f.properties.id}): ${fmt(byCode.get(f.properties.id), block.measure_format)}`,
      }),
    ],
  });
  const coperturaMappa = copertura === false ? "" : html`<p style="opacity:0.7; font-size:0.9rem">${textOf(block).mapCoverage(con.length, features.length)}${inLang(html, block.dimension_label || "NUTS3", langOf(block, "dimension_label"))}</p>`;
  return html`${head}${coperturaMappa}${senza.length ? voceSenzaDato(html, block) : ""}${chart}${avvisoMappa(html, block, geo, "nuts3")}`;
}

/** Dimensioni delle mappe italiane: più alte e con una larghezza massima, così il Paese non resta un francobollo in una colonna larga. */
function dimensioniMappa(width) {
  const larghezza = Math.min(width, 900);
  return { larghezza, altezza: Math.round(Math.min(700, Math.max(320, larghezza * 0.78))) };
}

/** Etichette compatte della legenda: numeri grandi senza sovrapposizioni. */
function formatTickMappa(block, fmt) {
  const locale = block._locale === "en" ? "en-GB" : "it-IT";
  return (value) => {
    if (!Number.isFinite(value)) return "";
    if (Math.abs(value) >= 1000) {
      return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 0 }).format(value);
    }
    return fmt(value, block.measure_format);
  };
}

/**
 * Mappa provinciale: join sul codice provincia (`prov_acr`, codice ISTAT) o,
 * in fallback, sul nome normalizzato. Non passa da `aggregateMapRows`: quel
 * raggruppamento fonde Bolzano e Trento nel Trentino, qui sono due province.
 */
function renderProvinceMap(block, { html, plot, width, fmt, geo, copertura }) {
  const head = blockHead(html, block);
  if (!geo?.provinceGeo || !block.data?.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.map, block, block.title ? langOf(block, "title") : "")}`;
  }
  const features = geo.provinceGeo.features || [];
  const indice = indiceProvince(features);
  const byKey = new Map();
  const fuori = [];
  for (const row of block.data) {
    const p = trovaProvincia(indice, row.region);
    if (!p || typeof row.value !== "number") {
      fuori.push(String(row.region));
      continue;
    }
    byKey.set(chiaveProvince(p), row.value);
  }
  const aree = new Map();
  for (const f of features) {
    const p = f.properties;
    if (p) aree.set(chiaveProvince(p), p);
  }
  const con = features.filter((f) => byKey.has(chiaveProvince(f.properties)));
  const senza = features.filter((f) => !byKey.has(chiaveProvince(f.properties)));
  const { larghezza, altezza } = dimensioniMappa(width);
  const tickFormat = formatTickMappa(block, fmt);
  const chart = plot.plot({
    width: larghezza,
    height: altezza,
    x: { axis: null },
    y: { axis: null },
    projection: { type: "mercator", domain: geo.provinceGeo },
    color: {
      // Quantile sui valori presenti: la scala lineare con poche unità molto
      // grandi (Roma, Milano) lasciava tutte le altre province dello stesso
      // colore chiaro. La legenda resta larga abbastanza per etichette compatte.
      type: "quantile",
      n: 5,
      domain: [...byKey.values()],
      range: sequential[scheme()],
      label: block.measure_label,
      legend: true,
      width: Math.min(420, larghezza),
      tickFormat,
    },
    marks: [
      senza.length
        ? plot.geo(senza, {
            ...SENZA_DATO,
            tip: true,
            title: (f) => `${f.properties.prov_name} (${f.properties.prov_acr}): ${textOf(block).mapNoData}`,
          })
        : null,
      con.length
        ? plot.geo(con, {
            fill: (f) => byKey.get(chiaveProvince(f.properties)),
            stroke: "#ffffff",
            strokeWidth: 0.25,
            tip: true,
            title: (f) => `${f.properties.prov_name} (${f.properties.prov_acr}): ${fmt(byKey.get(chiaveProvince(f.properties)), block.measure_format)}`,
          })
        : null,
      geo.confiniProv ? plot.geo(geo.confiniProv, { stroke: "#555", strokeWidth: 0.35 }) : null,
    ],
  });
  const coperturaMappa = copertura === false ? "" : html`<p style="opacity:0.7; font-size:0.9rem">${textOf(block).mapCoverageProvince(byKey.size, aree.size)}</p>`;
  const fuoriNota = fuori.length ? html`<p style="opacity:0.7; font-size:0.9rem">${textOf(block).mapOutside(fuori.join(", "))}</p>` : "";
  return html`${head}${coperturaMappa}${fuoriNota}${senza.length ? voceSenzaDato(html, block) : ""}${chart}${avvisoMappa(html, block, geo, "province")}`;
}

function renderMap(block, { html, plot, width, fmt, geo, d3, copertura }) {
  const livello = block.level || "regioni";
  // Geometria senza voce in geometrie.js: la mappa non si disegna per intero
  // (nemmeno il titolo); gli altri blocchi della pagina restano.
  if (geo && !geometria(geo.geometrie?.[livello])) {
    console.error(`Mappa non disegnata, geometria non registrata: ${geo.geometrie?.[livello]} (livello ${livello})`);
    return "";
  }
  if (livello === "nuts3") {
    return renderNuts3Map(block, { html, plot, width, fmt, geo, d3, copertura });
  }
  if (livello === "province") {
    return renderProvinceMap(block, { html, plot, width, fmt, geo, copertura });
  }
  const head = blockHead(html, block);
  if (!geo || !block.data.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.map, block, block.title ? langOf(block, "title") : "")}`;
  }
  const rows = aggregateMapRows(block.data, block.aggregation || "sum");
  const lookup = buildMapLookup(rows, geo.regioniGeo, "region", "value");
  const valueOf = (feature) => lookup.get(normalizzaReg(feature.properties.DEN_REG)) ?? null;
  const { larghezza, altezza } = dimensioniMappa(width);
  const chart = plot.plot({
    width: larghezza,
    height: altezza,
    x: { axis: null },
    y: { axis: null },
    projection: { type: "mercator", domain: geo.regioniGeo },
    color: {
      // Quantile sui valori delle aree (una volta per regione, non per
      // poligono) e legenda larga abbastanza per etichette compatte.
      type: "quantile",
      n: 5,
      domain: rows.map((row) => row.value).filter((value) => typeof value === "number"),
      range: sequential[scheme()],
      label: block.measure_label,
      legend: true,
      width: Math.min(420, larghezza),
      tickFormat: formatTickMappa(block, fmt),
    },
    marks: [
      plot.geo(geo.regioniGeo, {
        fill: valueOf,
        stroke: "#fff",
        strokeWidth: 0.5,
        tip: true,
        title: (feature) => `${feature.properties.DEN_REG}: ${fmt(valueOf(feature), block.measure_format)}`,
      }),
      plot.geo(geo.confiniReg, { stroke: "#555", strokeWidth: 0.5 }),
    ],
  });
  return html`${head}<p style="opacity:0.7; font-size:0.9rem">${inLang(html, block.dimension_label, langOf(block, "dimension_label"))}${textOf(block).mapLatest}</p>${chart}${avvisoMappa(html, block, geo, livello)}`;
}

function renderRanking(block, { html, plot, width, fmt, anno }) {
  const head = blockHead(html, block);
  // Con il selettore anno la classifica si filtra sul blocco; il `top` è già
  // calcolato per anno lato build.
  const conAnno = Array.isArray(block.data) && block.data.some((r) => r.year != null);
  const righe = anno != null && conAnno ? block.data.filter((r) => r.year === anno) : block.data;
  if (!righe.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.ranking, block, block.title ? langOf(block, "title") : "")}`;
  }
  const annoMostrato = anno != null && conAnno ? anno : block.year;
  if (block.view === "bars") {
    // `renderBars` è generico e parla di `value_format`; il ranking dichiara
    // `measure_format`. Senza questa mappatura le barre stampavano numeri
    // grezzi per `pct` ed `euroCompact` (con `num` non si vedeva).
    return renderBars(
      { ...block, data: righe, x: "value", y: "label", value_format: block.measure_format },
      { html, plot, width, fmt }
    );
  }
  const subtitle = annoMostrato ? textOf(block).rankingYear(annoMostrato) : "";
  return html`${head}<p style="opacity:0.7; font-size:0.9rem">${subtitle}${inLang(html, block.measure_label, langOf(block, "measure_label"))}</p>
    <table>
      <thead><tr><th>#</th><th>${inLang(html, block.dimension_label, langOf(block, "dimension_label"))}</th><th>${inLang(html, block.measure_label, langOf(block, "measure_label"))}</th></tr></thead>
      <tbody>${righe.map(
        (row, index) => html`<tr>
          <td>${index + 1}</td>
          <td>${inLang(html, row.label, block._values)}</td>
          <td>${fmt(row.value, block.measure_format)}</td>
        </tr>`
      )}</tbody>
    </table>`;
}

const RENDERERS = {
  kpi: renderKpi,
  series: renderSeries,
  series_by: renderSeriesBy,
  composition: renderComposition,
  map: renderMap,
  ranking: renderRanking,
};

export function renderBlock(block, ctx) {
  const render = RENDERERS[block.type];
  const local = localizeBlock(block, ctx.locale);
  if (!render) return ctx.html`<p><em>${textOf(local).unsupported}${block.type}</em></p>`;
  return render(local, ctx);
}

/** Margine per l'etichetta più lunga dell'asse: con 76 px «2.000.000 mln €» era tagliata. */
function conMargine(block, fmt) {
  if ((block.type !== "series" && block.type !== "series_by") || !block.data?.length) return block;
  const lunga = Math.max(...block.data.map((d) => fmt(d.y, block.y_format).length));
  return { ...block, margin_left: Math.max(76, Math.round(12 + lunga * 6.2)) };
}

export function renderBlocks(blocks, ctx) {
  return (blocks || []).map((block) => renderBlock(conMargine(block, ctx.fmt), ctx));
}
