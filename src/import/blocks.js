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

import { pct } from "./format-utils.js";
import { classiMappa, codiceRegione, modelloMappa, modelloRegioni, montaMappa, proiettaItalia, tracciati, valoriRegioni, vistaMappa } from "./choropleth-map.js";
import { normalizzaReg } from "./geo-utils.js";
import { avvisoGeometria, geometria } from "./geometrie.js";
import { categorical, scheme, sequential } from "./palette.js";

export { classiMappa };

// Colori dei dati dalla palette del Lab (lab-ops/standards/data-palette.md).
// L'accento di marca non è un colore di serie (lab-ops#114).
const series = (index = 0) => categorical[scheme()][index % categorical[scheme()].length];
// Stesso slot come token CSS: segue il tema scelto sul sito, anche senza
// ridisegnare il grafico. Valori di `palette.js` ripetuti in tokens.css; la
// corrispondenza è verificata in tests/composition.test.mjs.
const serieTema = (index = 0) => {
  const slot = index % categorical.light.length;
  return `var(--dcl-cat-${slot + 1}, ${categorical[scheme()][slot]})`;
};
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
    fallback: { bars: "Barre", series: "Serie", composition: "Composizione", map: "Mappa", ranking: "Classifica" },
    mapNoData: "nessun dato",
    mapClasses: "Ogni classe di colore raggruppa circa lo stesso numero di aree con dati disponibili.",
    rankingYear: (year) => `Anno ${year} · `,
    compositionBy: "Composizione per ",
    share: "Quota",
    value: "Valore",
    unsupported: "Blocco non supportato: ",
  },
  en: {
    empty: (label) => `${label}: no data available.`,
    emptySuffix: ": no data available.",
    fallback: { bars: "Bars", series: "Series", composition: "Composition", map: "Map", ranking: "Ranking" },
    mapNoData: "no data",
    mapClasses: "Each colour class groups approximately the same number of areas with available data.",
    rankingYear: (year) => `Year ${year} · `,
    compositionBy: "Composition by ",
    share: "Share",
    value: "Value",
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
 * Larghezze medie del testo a 12px: 6,4px per carattere nelle
 * etichette della dimensione, 7,4 nei valori (spazio iniziale + cifre).
 */
export function marginiBarre({ larghezza, etichette = [], valori = [], marginLeft, marginRight }) {
  const caratteri = 6.4;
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

/**
 * `bars` — barre orizzontali ordinate, con etichetta del valore.
 *
 * Portato dal pilota `spike/blocks-pilot`, con i colori della palette: prima
 * usava `PALETTE.bar`, che dopo il merge del brand non esiste più.
 *
 * `fill`: "value" = il colore codifica la misura (scala sequenziale),
 * "category" = una tinta per categoria, assente = tinta unica.
 */
function renderBars(block, { html, plot, width, fmt, cornice }) {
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
  // Oltre quel tetto il nome sta sopra la sua barra, come nel prototipo, così si legge intero.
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
  const sopra = etichette.some((t) => t.length > caratteriY);
  // Un nome più largo del grafico va a capo: due righe per tutte le barre.
  const righe = etichette.some((t) => t.length * 6.6 > larghezza - 16) ? 2 : 1;
  const riga = 28 + 16 * righe;
  const BARRA = 18;
  const fondo = riga * 0.45; // dal centro al bordo inferiore della fascia (padding 0.1)
  const dominio = block.domain ?? (massimo === minimo
    ? [minimo, massimo * 1.15 || 1]
    : [Math.min(0, minimo), massimo]);
  const chart = plot.plot({
    width: larghezza,
    // Più alto dei grafici a linea: i nomi a sinistra tolgono larghezza alle barre.
    height: block.height ?? (sopra ? riga * etichette.length + 50 : Math.round(Math.min(460, Math.max(360, larghezza * 0.58)))),
    marginLeft: sopra ? 12 : margine,
    marginRight: margineDestro,
    style: STILE,
    x: {
      tickSize: 0,
      // Senza etichetta esplicita Plot scriveva «value →», che nel ranking
      // non dice niente: meglio il nome della misura.
      label: cornice ? null : block.x_label ?? block.measure_label ?? null,
      domain: dominio,
      tickFormat: (value) => fmt(value, block.value_format),
    },
    y: { label: null, tickSize: 0, ...(sopra ? { axis: null, padding: 0.1 } : {}) },
    color:
      block.fill === "value" ? { range: sequential[scheme()], legend: false } : undefined,
    marks: [
      plot.gridX(GRIGLIA),
      block.rule != null
        ? plot.ruleX([block.rule], { stroke: "#d95f0e", strokeDasharray: "4 4" })
        : null,
      plot.barX(block.data, {
        x: xf,
        y: yf,
        fill: block.fill === "category" ? yf : block.fill === "value" ? xf : series(0),
        sort: { y: "-x" },
        tip: true,
        ...(sopra ? { insetTop: fondo * 2 - BARRA } : {}),
      }),
      sopra
        ? plot.text(block.data, {
            y: yf,
            text: yf,
            frameAnchor: "left",
            lineAnchor: "bottom",
            lineWidth: (larghezza - 16) / 12,
            dy: fondo - BARRA - 6,
            fontWeight: 500,
            fill: "var(--dcl-ink, var(--theme-foreground))",
          })
        : null,
      block.show_value === false
        ? null
        : plot.text(block.data, {
            x: xf,
            y: yf,
            text: (d) => " " + fmt(d[xf], block.label_format ?? block.value_format),
            dx: 6,
            dy: sopra ? fondo - BARRA / 2 : 0,
            textAnchor: "start",
            fontWeight: 600,
            fill: "var(--dcl-ink, var(--theme-foreground))",
          }),
      plot.ruleX([0], { stroke: ASSE }),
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
      celle.push({ label: `Δ ${serie[0].x}→${sel}`, value: Math.round(delta * 10) / 10, format: "deltaPct", anno: sel });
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

// Assi e griglia dei grafici del prototipo (GhgDetailChart): testo del corpo del
// sito, linee dai token, che seguono il tema senza ridisegnare.
const ASSE = "var(--dcl-chart-axis, var(--theme-foreground-faint))";
const GRIGLIA = { stroke: "var(--dcl-chart-grid, var(--theme-foreground-faintest))", strokeOpacity: 1 };
const STILE = { fontFamily: "var(--dcl-font-sans, var(--sans-serif))", fontSize: "12px", color: "var(--dcl-ink-muted, var(--theme-foreground-muted))", fontVariantNumeric: "tabular-nums" };

function renderSeries(block, { html, plot, width, fmt, cornice }) {
  const head = blockHead(html, block);
  if (block.data.length < 2) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.series, block, block.title ? langOf(block, "title") : "")}`;
  }
  const first = block.data[0].x;
  const last = block.data[block.data.length - 1].x;
  // Seconda linea dal mart (media UE, media paese): stesso asse, colore
  // neutro tratteggiato, così non compete con la serie principale.
  const due = Boolean(block.secondary_label) && block.data.some((d) => d.s != null);
  const finale = (campo) => block.data.findLast((d) => d[campo] != null);
  // A fine linea il valore e, se ci sono due serie e lo spazio basta, il nome.
  const capi = [{ campo: "y", nome: block.y_label, fill: serieTema(0), main: true }, ...(due ? [{ campo: "s", nome: block.secondary_label, fill: SECONDARY_SERIES }] : [])]
    .map((c) => ({ ...c, punto: finale(c.campo) })).filter((c) => c.punto)
    .map((c) => ({ ...c, valore: fmt(c.punto[c.campo], block.y_format) }));
  const larga = (testi) => Math.round(18 + Math.max(0, ...testi.map((t) => t.length)) * 6.4);
  const conNome = due && larga(capi.map((c) => `${c.nome} · ${c.valore}`)) <= width * 0.3;
  const testo = (c) => (conNome ? `${c.nome} · ${c.valore}` : c.valore);
  const height = altezzaSerie(width, 300);
  // Due etichette troppo vicine si allontanano quanto basta a leggerle.
  const valori = block.data.flatMap((d) => [d.y, due ? d.s : null]).filter((v) => v != null);
  const scala = (height - 50) / (Math.max(0, ...valori) - Math.min(0, ...valori) || 1);
  const distanza = capi.length === 2 ? (capi[0].punto.y - capi[1].punto.s) * scala : Infinity;
  const scarto = Math.abs(distanza) < 14 ? (14 - Math.abs(distanza)) / 2 : 0;
  // Un anno isolato tra due vuoti non ha una linea: si vede solo con il suo punto.
  const isolati = (campo) => block.data.filter((d, i) => d[campo] != null && block.data[i - 1]?.[campo] == null && block.data[i + 1]?.[campo] == null);
  const chart = plot.plot({
    width,
    height,
    style: STILE,
    marginLeft: block.margin_left ?? 76,
    marginRight: larga(capi.map(testo)),
    x: { tickFormat: String, label: null, ticks: etichetteAsse(block.data.map((d) => d.x), width - 150), tickSize: 0 },
    y: {
      label: cornice ? null : block.y_label,
      tickFormat: (value) => fmt(value, block.y_format),
      tickSize: 0,
    },
    marks: [
      plot.gridY(GRIGLIA),
      plot.ruleY([0], { stroke: ASSE }),
      plot.ruleX([first], { stroke: ASSE }),
      due ? plot.lineY(block.data, { x: "x", y: "s", stroke: SECONDARY_SERIES, strokeWidth: 1.5, strokeDasharray: "4 2.5", tip: true }) : null,
      plot.lineY(block.data, { x: "x", y: "y", stroke: serieTema(0), strokeWidth: 2.6, tip: true }),
      ...capi.map((c) => plot.dot([...isolati(c.campo), c.punto], { x: "x", y: c.campo, r: c.main ? 3.8 : 2.5, fill: c.fill })),
      ...capi.map((c, i) => plot.text([c.punto], {
        x: "x", y: c.campo, text: () => testo(c), textAnchor: "start", dx: 9, fontWeight: c.main ? 600 : 500, fill: c.fill,
        dy: (i === 0) === (distanza >= 0) ? -scarto : scarto,
      })),
    ].filter(Boolean),
  });
  let legenda = "";
  if (due && !conNome) {
    legenda = html`<p class="dcl-chart-key"><span><span style="border-top:3px solid ${serieTema(0)}"></span>${inLang(html, block.y_label, langOf(block, "y_label"))}</span><span><span style="border-top:2px dashed ${SECONDARY_SERIES}"></span>${inLang(html, block.secondary_label, langOf(block, "secondary_label"))}</span></p>`;
  } else if (!due && !cornice) {
    legenda = html`<p style="opacity:0.7; font-size:0.9rem">${inLang(html, block.y_label, langOf(block, "y_label"))}, ${first}–${last}</p>`;
  }
  return html`${head}${legenda}${chart}`;
}

/**
 * Righe di una composizione con la quota sul totale dell'anno, in percentuale:
 * la stessa per suggerimento e tabella equivalente. `null` se il valore manca o
 * se il totale non permette una quota (zero, o un valore negativo nell'anno).
 */
export function quoteComposizione(block) {
  const valido = (d) => d.y != null && Number.isFinite(d.y);
  const totali = new Map();
  for (const d of block.data.filter(valido)) {
    totali.set(d.x, d.y < 0 ? NaN : (totali.get(d.x) ?? 0) + d.y);
  }
  return block.data.map((d) => {
    const totale = totali.get(d.x);
    return { ...d, quota: valido(d) && totale > 0 ? (d.y / totale) * 100 : null };
  });
}

/**
 * Anni da scrivere sull'asse quando non ci stanno tutti: a passo costante
 * contando dall'ultimo, che resta sempre. Le barre restano tutte.
 */
export function etichetteAsse(valori, spazio) {
  const larga = Math.max(...valori.map((v) => String(v).length)) * 7 + 10;
  const passo = Math.max(1, Math.ceil((larga * valori.length) / spazio));
  return valori.filter((_, i) => (valori.length - 1 - i) % passo === 0);
}

// Linea tra i segmenti: spessore, e altezza minima (px) del segmento che la ospita.
const SEPARATORE = 0.75;
const SEPARATORE_MINIMO = 3;

/**
 * Confini tra i segmenti di ogni barra, per la linea che li separa: colori
 * vicini possono avere la stessa luminosità. La linea sta dentro il segmento più
 * alto dei due (`sotto`: quello inferiore), così uno molto piccolo non viene
 * coperto; se nessuno dei due la può ospitare non c'è. Le barre non cambiano:
 * altezze e proporzioni restano quelle dei dati. `altezza`: area del grafico in px.
 */
export function confiniComposizione(block, altezza) {
  const barre = new Map();
  for (const d of quoteComposizione(block)) {
    if (d.quota > 0) barre.set(d.x, [...(barre.get(d.x) ?? []), d]);
  }
  const totale = (segmenti) => segmenti.reduce((somma, d) => somma + d.y, 0);
  const massimo = Math.max(...[...barre.values()].map(totale));
  return [...barre].flatMap(([x, segmenti]) => {
    const fondo = block.normalize ? totale(segmenti) : massimo;
    let y = 0;
    return segmenti.slice(1).flatMap((sopra, i) => {
      const sotto = segmenti[i];
      y += sotto.y;
      if ((Math.max(sotto.y, sopra.y) / fondo) * altezza < SEPARATORE_MINIMO) return [];
      return [{ x, y: block.normalize ? y / fondo : y, sotto: sotto.y >= sopra.y }];
    });
  });
}

function renderComposition(block, { html, plot, width, fmt, locale, cornice }) {
  const head = blockHead(html, block);
  if (!block.data.length) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.composition, block, block.title ? langOf(block, "title") : "")}`;
  }
  const T = textOf(block);
  const anni = [...new Set(block.data.map((d) => d.x))].sort((a, b) => (a < b ? -1 : 1));
  const dettaglio = (d) =>
    [
      d.group,
      String(d.x),
      block.normalize && d.quota != null ? `${T.share}: ${pct(d.quota, 1, locale)}` : null,
      `${T.value}: ${fmt(d.y, block.y_format)}`,
    ].filter(Boolean).join("\n");
  const height = altezzaSerie(width, 340);
  // 50: margini verticali di Plot (20 sopra, 30 sotto).
  const confini = confiniComposizione(block, height - 50);
  const chart = plot.plot({
    width,
    height,
    style: STILE,
    // 60: margini orizzontali di Plot (40 a sinistra, 20 a destra).
    x: { tickFormat: String, label: cornice ? null : block.x_label, ticks: etichetteAsse(anni, width - 60), tickSize: 0 },
    y: block.normalize
      ? {
          tickSize: 0,
          label: cornice ? null : block.y_label,
          // Lo stack è normalizzato a [0,1]: il dominio va detto esplicito,
          // altrimenti l'asse mostra i valori assoluti (20.000.000.000.000).
          domain: [0, 1],
          tickFormat: (value) => `${Math.round(value * 100)}%`,
        }
      : {
          tickSize: 0,
          label: cornice ? null : block.y_label,
          tickFormat: (value) => fmt(value, block.y_format),
        },
    color: {
      domain: block.groups || [],
      range: (block.groups || []).map((_, index) => serieTema(index)),
      legend: true,
    },
    marks: [
      plot.gridY(GRIGLIA),
      plot.barY(quoteComposizione(block), {
        x: "x",
        y: "y",
        fill: "group",
        title: dettaglio,
        tip: true,
        // Plot 0.6 usa `offset: "normalize"`: `stack: "normalize"` viene
        // ignorato e lascia le barre (valori assoluti enormi) fuori dall'SVG.
        ...(block.normalize ? { offset: "normalize" } : {}),
      }),
      ...[true, false].map((sotto) =>
        // Rettangoli di altezza nulla allungati verso il segmento che ospita la
        // linea: `tickY` aggiungerebbe mezzo pixel sugli schermi normali.
        plot.barY(confini.filter((c) => c.sotto === sotto), {
          x: "x",
          y1: "y",
          y2: "y",
          [sotto ? "insetBottom" : "insetTop"]: -SEPARATORE,
          fill: "var(--dcl-surface, var(--theme-background))",
          ariaHidden: "true",
        }),
      ),
      plot.ruleY([0], { stroke: ASSE }),
    ],
  });
  // I quadratini della legenda sono decorativi: il nome è nel testo accanto. Le
  // voci sono un elenco, altrimenti il lettore di schermo le legge attaccate.
  for (const svg of chart.querySelectorAll('[class*="-swatch"] > svg')) {
    svg.setAttribute("aria-hidden", "true");
    svg.parentElement.setAttribute("role", "listitem");
    svg.parentElement.parentElement.setAttribute("role", "list");
  }
  return html`${head}${cornice ? "" : html`<p style="opacity:0.7; font-size:0.9rem">${T.compositionBy}${inLang(html, block.by_label, langOf(block, "by_label"))}</p>`}${chart}`;
}

// Le fonti dividono spesso le due P.A. (Bolzano/Trento): il TopoJSON ha una
// sola regione, e il lookup generico scarta i nomi ambigui. Si aggregano qui.
const PA_PATTERN = /(?:BOLZANO|TRENTO|TRENTINO)/;

export function aggregateMapRows(rows) {
  const totals = new Map();
  for (const row of rows || []) {
    if (!row || row.region == null || row.value == null) continue;
    const key = normalizzaReg(String(row.region));
    const target = PA_PATTERN.test(key) ? "Trentino-Alto Adige" : String(row.region);
    const targetKey = normalizzaReg(target);
    const current = totals.get(targetKey);
    totals.set(targetKey, {
      region: target,
      value: (current ? current.value : 0) + row.value,
    });
  }
  return [...totals.values()];
}

/**
 * Mappa di un blocco: cornice, legenda e riepilogo di `choropleth-map.js`. I
 * territori e i valori non dipendono dalla geometria, quindi la pagina ricava lo
 * stesso modello al build, per la tabella equivalente.
 */
export function modelloBlocco(block, nuts3) {
  if (block.level !== "nuts3") return modelloRegioni(valoriRegioni(aggregateMapRows(block.data)));
  const aree = areeNuts3(nuts3).map(({ properties: { id, na } }) => ({ id, nome: na ?? id, codice: `NUTS 3 ${id}` }));
  return modelloMappa({ aree: aree.sort((a, b) => (a.id < b.id ? -1 : 1)), valori: valoriPerCodice(block.data) });
}

/** Opzioni del componente per un blocco: formato, periodo e testi nella lingua della pagina. */
export function opzioniMappa(block, { fmt, fonte = "", id = "mappa", anno = block.year }) {
  const locale = block._locale ?? "it";
  const compatto = block.measure_format === "euroCompact";
  return {
    id,
    locale,
    formato: (v) => fmt(v, block.measure_format),
    // Solo «€ 2,1 Mld» arrotonda: gli altri formati sono già per esteso.
    esatto: (v) => (!compatto ? "" : locale === "en" ? `€${fmt(v, "num")}` : `${fmt(v, "num")} €`),
    periodo: String(anno ?? "—"),
    fonte,
    misura: block.measure_label ?? "",
    marca: langOf(block, "measure_label"),
    unita: unitaDi(block.measure_label, block.measure_format, locale),
    titolo: [block.title || block.measure_label, anno].filter(Boolean).join(" · "),
    ...(block.level === "nuts3" ? { scorri: true, italia: false } : {}),
  };
}

const UNITA = {
  it: { euroCompact: "€", mlnEur: "mln €", pct: "%" },
  en: { euroCompact: "€", mlnEur: "€ m", pct: "%" },
};
/** Unità di una misura: dal formato, altrimenti il nome della misura, che la contiene. */
export const unitaDi = (misura, formato, locale = "it") => (UNITA[locale] ?? UNITA.it)[formato] ?? misura ?? "";

// Riquadro delle aree NUTS 3, quasi quadrato come l'Europa continentale.
const RIQUADRO_EUROPA = [600, 588];

function renderMap(block, { html, fmt, geo, d3, cornice, fonte, id }) {
  const livello = block.level || "regioni";
  // Geometria senza voce in geometrie.js: la mappa non si disegna per intero
  // (nemmeno il titolo); gli altri blocchi della pagina restano.
  if (geo && !geometria(geo.geometrie?.[livello])) {
    console.error(`Mappa non disegnata, geometria non registrata: ${geo.geometrie?.[livello]} (livello ${livello})`);
    return "";
  }
  const head = blockHead(html, block);
  const nuts3 = livello === "nuts3";
  const modello = (nuts3 ? geo?.nuts3 : geo) && block.data?.length ? modelloBlocco(block, geo.nuts3) : null;
  if (!modello?.coperte) {
    return html`${head}${emptyBlock(html, block.title || textOf(block).fallback.map, block, block.title ? langOf(block, "title") : "")}`;
  }
  const o = opzioniMappa(block, { fmt, fonte, id });
  if (nuts3) {
    const aree = areeNuts3(geo.nuts3);
    // Riquadro continentale: Azzorre, Canarie, Madera e Svalbard lo allargherebbero
    // fino a rendere l'Europa illeggibile. Senza d3, proiezione equirettangolare a 52°N.
    const [w, h] = (o.riquadro = RIQUADRO_EUROPA);
    const proiezione = d3?.geoAzimuthalEqualArea().rotate([-10, -52]).fitExtent([[8, 8], [w - 8, h - 8]], { type: "FeatureCollection", features: aree });
    o.tracciati = tracciati(aree, proiezione ? (lon, lat) => proiezione([lon, lat]) : (lon, lat) => [(lon + 25) * 9.2, (72 - lat) * 15], (f) => f.properties.id);
  } else {
    o.tracciati = tracciati(geo.regioniGeo.features, proiettaItalia, (f) => codiceRegione(f.properties));
  }
  o.avviso = avvisoGeometria(geo.geometrie[livello], block._locale);
  const host = html`<div class="dcl-map-host"></div>`;
  host.innerHTML = vistaMappa(modello, o);
  // Nella pagina del dataset la collega `mountDatasetDetail`, con filtro e tabella.
  if (!cornice) montaMappa(host, modello, o);
  return html`${head}${host}`;
}

function renderRanking(block, { html, plot, width, fmt, anno, cornice }) {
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
      { html, plot, width, fmt, cornice }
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
  if (block.type !== "series" || !block.data?.length) return block;
  const lunga = Math.max(...block.data.map((d) => fmt(d.y, block.y_format).length));
  return { ...block, margin_left: Math.max(76, Math.round(12 + lunga * 6.2)) };
}

export function renderBlocks(blocks, ctx) {
  return (blocks || []).map((block) => renderBlock(conMargine(block, ctx.fmt), ctx));
}
