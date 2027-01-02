/**
 * dataset-detail.js — blocchi della pagina unificata del dataset
 * (`/catalogo/:slug`, `/en/catalog/:slug`; F1 lotto 1).
 *
 * Funzioni pure (testi, anni, tabelle equivalenti in HTML), usate dal template
 * al build e dal browser, e `mountDatasetDetail`, che disegna i grafici con i
 * renderer di blocks.js. Senza JavaScript restano le tabelle.
 *
 * Nessun dato imputato: un anno o un'area senza valore resta «nessun dato» in
 * grafico, legenda, tooltip e tabella, sempre distinto dallo zero.
 */
import { areeNuts3, celleKpi, localizeBlock, modelloBlocco, opzioniMappa, quoteComposizione, renderBlock, valoriPerCodice } from "./blocks.js";
import { montaMappa, tabellaMappa } from "./choropleth-map.js";
import { euroCompact, num, numFix, pct } from "./format-utils.js";
import { intlLocale } from "./i18n/locale.js";

// `approvato`: testi di F1 approvati il 23/12/2026; gli altri nuovi sono nel
// report di F1 lotto 1 come proposte.
export const DETAIL_TEXT = {
  it: {
    // approvato
    media: "La media UE è la media semplice dei paesi UE27 con dati in quell'anno: non è ponderata per popolazione e i paesi inclusi possono cambiare.",
    mediaBreve: "Media semplice dei paesi UE27 con dato",
    paesiMedia: "Paesi nella media UE",
    aumenti: "La classifica confronta il primo e l'ultimo anno disponibili per ciascuna area: i periodi possono essere diversi.",
    coperturaItalia: (n, tot, anno) => `Italia: ${n} aree NUTS 3 su ${tot} con dato nel ${anno}`,
    copertura: (n, tot, anno) => `Aree con dato: ${n} su ${tot}, anno ${anno}`,
    soloConDato: "Sono confrontate solo le aree con dato.",
    annoMostrato: (a, b, livello) => `Anno mostrato: ${a}. Il ${b} non è disponibile per ${livello}.`,
    annoFisso: (a) => `Anno ${a}, non segue la selezione`,
    periodo: "Periodo",
    noData: "nessun dato",
    // approvati il 23/12/2026
    kpiTitle: "Indicatori principali",
    aumentiAnni: "primo e ultimo anno disponibili",
    annoScelto: (a) => `Anno mostrato: ${a}.`,
    selettore: "Anno",
    selettoreNota: "La selezione agisce su indicatori e classifica.",
    selettoreNotaKpi: "La selezione agisce sugli indicatori.",
    livelloKpi: "questi indicatori",
    livelli: { Provincia: "le province", Regione: "le regioni" },
    livelloAltro: "questa classifica",
    anniVuoti: (l) => `Anni senza dati: ${l}.`,
    grafico: "Grafico",
    tabella: "Tabella equivalente",
    vista: "Vista",
    classi: "Ogni classe di colore raggruppa circa lo stesso numero di aree con dati disponibili.",
    // alternativa testuale dei grafici
    altSerie: (m, v, a, w, b) => `${m}: da ${v} nel ${a} a ${w} nel ${b}.`,
    altQuote: (a, l) => `Nel ${a}: ${l}.`,
    altPrimi: (p, v, u, w) => `Al primo posto ${p} (${v}), all'ultimo posto dell'elenco ${u} (${w}).`,
    altTabella: "Tutti i valori sono nella tabella equivalente.",
    posizione: "Posizione",
    codice: "Codice",
    area: "Area",
    paese: "Paese",
    valore: "Valore",
    gruppo: "Gruppo",
    anno: "Anno",
    cerca: "Cerca area o codice",
    tutti: "Tutti i paesi",
    righe: (n, tot) => `Aree elencate: ${n} su ${tot}`,
    nonDisegnati: (n, anno) => `${n} ${n === 1 ? "valore" : "valori"} del ${anno} non ${n === 1 ? "compare" : "compaiono"} sulla mappa: `,
    motivi: {
      altraEdizione: (n) => (n === 1 ? "1 usa un codice di un'altra edizione NUTS" : `${n} usano codici di un'altra edizione NUTS`),
      esclusi: (n) => (n === 1 ? "1 riguarda un territorio non incluso nei confini utilizzati" : `${n} riguardano territori non inclusi nei confini utilizzati`),
      fuori: (n) => (n === 1 ? "1 riguarda un'area fuori dall'inquadratura" : `${n} riguardano aree fuori dall'inquadratura`),
      nonAttribuiti: (n) => (n === 1 ? "1 non è attribuito a un'area specifica" : `${n} non sono attribuiti a un'area specifica`),
    },
    e: " e ",
    trentino: "Trentino-Alto Adige: somma delle province autonome di Bolzano e Trento.",
  },
  en: {
    media: "The EU average is the simple mean of EU27 countries with data for that year: it is not population-weighted and the countries included may change.",
    mediaBreve: "Simple mean of EU27 countries with data",
    paesiMedia: "Countries in the EU average",
    aumenti: "The ranking compares the first and last years available for each area: the periods may differ.",
    coperturaItalia: (n, tot, anno) => `Italy: ${n} of ${tot} NUTS 3 regions with data in ${anno}`,
    copertura: (n, tot, anno) => `Regions with data: ${n} of ${tot}, year ${anno}`,
    soloConDato: "Only regions with data are compared.",
    annoMostrato: (a, b, livello) => `Year shown: ${a}. ${b} is not available for ${livello}.`,
    annoFisso: (a) => `Year ${a}, not affected by the selection`,
    periodo: "Period",
    noData: "no data",
    kpiTitle: "Key figures",
    aumentiAnni: "first and last years available",
    annoScelto: (a) => `Year shown: ${a}.`,
    selettore: "Year",
    selettoreNota: "The selection applies to the key figures and the ranking.",
    selettoreNotaKpi: "The selection applies to the key figures.",
    livelloKpi: "these figures",
    livelli: { Provincia: "provinces", Regione: "regions" },
    livelloAltro: "this ranking",
    anniVuoti: (l) => `Years without data: ${l}.`,
    grafico: "Chart",
    tabella: "Equivalent table",
    vista: "View",
    classi: "Each colour class groups approximately the same number of areas with available data.",
    altSerie: (m, v, a, w, b) => `${m}: from ${v} in ${a} to ${w} in ${b}.`,
    altQuote: (a, l) => `In ${a}: ${l}.`,
    altPrimi: (p, v, u, w) => `First in the list: ${p} (${v}); last in the list: ${u} (${w}).`,
    altTabella: "All values are in the equivalent table.",
    posizione: "Rank",
    codice: "Code",
    area: "Region",
    paese: "Country",
    valore: "Value",
    gruppo: "Group",
    anno: "Year",
    cerca: "Search region or code",
    tutti: "All countries",
    righe: (n, tot) => `Regions listed: ${n} of ${tot}`,
    nonDisegnati: (n, anno) => `${n} ${n === 1 ? "value" : "values"} for ${anno} ${n === 1 ? "does" : "do"} not appear on the map: `,
    motivi: {
      altraEdizione: (n) => (n === 1 ? "1 uses a code from another NUTS edition" : `${n} use codes from another NUTS edition`),
      esclusi: (n) => (n === 1 ? "1 refers to a territory not included in the boundaries used" : `${n} refer to territories not included in the boundaries used`),
      fuori: (n) => (n === 1 ? "1 refers to a region outside the map frame" : `${n} refer to regions outside the map frame`),
      nonAttribuiti: (n) => (n === 1 ? "1 is not assigned to a specific region" : `${n} are not assigned to a specific region`),
    },
    e: " and ",
    trentino: "Trentino-Alto Adige: sum of the autonomous provinces of Bolzano and Trento.",
  },
};

const tx = (locale) => DETAIL_TEXT[locale] ?? DETAIL_TEXT.it;

export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Formati dei valori, gli stessi della scheda (`fmt` in pages/data-card.js). */
export function formatter(locale = "it") {
  const en = locale === "en";
  return (value, format) => {
    if (value == null) return "—";
    if (format === "euroCompact") return euroCompact(value, locale);
    if (format === "mlnEur") return en ? `€${num(value, "en")} m` : `${num(value)} mln €`;
    if (format === "pct") return pct(value, 1, locale);
    if (format === "deltaPct") return `${value >= 0 ? "+" : ""}${numFix(value, 1, locale)}%`;
    return num(value, locale);
  };
}

/** Data `AAAA-MM-GG…` per esteso, in UTC. */
export function dataEstesa(iso, locale = "it") {
  const d = new Date(iso ?? NaN);
  return Number.isNaN(d.getTime()) ? "" : new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}

// ── Anni ────────────────────────────────────────────────────────────────────

const eClassificaPerAnno = (b) => b.type === "ranking" && (b.data || []).some((r) => r.year != null);

/** Anni del selettore, dal più recente: serie delle KPI e classifiche per anno, i soli blocchi su cui agisce. */
export function anniSelezionabili(blocks) {
  const anni = (blocks || []).flatMap((b) => {
    if (b.type === "kpi") return b.items.flatMap((i) => (i.series || []).map((p) => p.x));
    return eClassificaPerAnno(b) ? b.data.map((r) => r.year) : [];
  });
  return [...new Set(anni)].filter(Number.isInteger).sort((a, b) => b - a);
}

/** Anno mostrato da un blocco: quello scelto se c'è, altrimenti l'ultimo disponibile, `diverso`. */
export function annoBlocco(block, scelto) {
  if (block.type === "kpi") {
    const mostrato = celleKpi(block, scelto)[0]?.anno ?? null;
    return { anno: mostrato, diverso: scelto != null && mostrato != null && mostrato !== scelto };
  }
  if (!eClassificaPerAnno(block)) return { anno: block.year ?? null, diverso: false };
  const anni = [...new Set(block.data.map((r) => r.year))];
  if (scelto == null || anni.includes(scelto)) return { anno: scelto ?? block.year, diverso: false };
  return { anno: Math.max(...anni), diverso: true };
}

/** Serie con gli anni mancanti espliciti (`null`): la linea si interrompe, la tabella li dichiara. */
export function serieCompleta(data) {
  if (!data.length || !data.every((p) => Number.isInteger(p.x))) return { data, vuoti: [] };
  const per = new Map(data.map((p) => [p.x, p]));
  const anni = [...per.keys()];
  const out = [];
  const vuoti = [];
  for (let x = Math.min(...anni); x <= Math.max(...anni); x += 1) {
    const p = per.get(x);
    if (!p || p.y == null) vuoti.push(x);
    out.push(p ?? { x, y: null, s: null });
  }
  return { data: out, vuoti };
}

/** Titolo del blocco con l'anno o il periodo dei suoi dati. */
export function titoloBlocco(block, scelto, locale = "it") {
  const T = tx(locale);
  if (block.type === "series") return `${block.title} · ${block.data[0].x}–${block.data[block.data.length - 1].x}`;
  if (block.type === "composition") {
    const anni = block.data.map((d) => d.x).sort((a, b) => (a < b ? -1 : 1));
    if (!anni.length) return block.title;
    return `${block.title} · ${anni[0] === anni.at(-1) ? anni[0] : `${anni[0]}–${anni.at(-1)}`}`;
  }
  const { anno } = annoBlocco(block, scelto);
  if (block.type === "kpi") return `${T.kpiTitle} · ${anno}`;
  return `${block.title} · ${anno ?? T.aumentiAnni}`;
}

/** Il blocco segue il selettore? */
export const segueSelezione = (block) => block.type === "kpi" || eClassificaPerAnno(block);

// ── Copertura ───────────────────────────────────────────────────────────────

/** Aree disegnate con e senza valore; Italia a parte. Le aree extra-regio (ZZZ) non sono nella geometria. */
export function coperturaNuts3(block, nuts3) {
  const valori = valoriPerCodice(block.data);
  const aree = areeNuts3(nuts3).map((f) => f.properties.id);
  const conta = (ids) => ({ n: ids.filter((id) => valori.has(id)).length, tot: ids.length });
  // `modello`: ciò che la cornice scrive al build, senza le 1.475 aree.
  const { coperte, totale, massimo, minimo, equilibrate } = modelloBlocco(block, nuts3);
  return { ...conta(aree), italia: conta(aree.filter((id) => id.startsWith("IT"))), anno: block.year, modello: { aree: [], coperte, totale, massimo, minimo, equilibrate } };
}

/** Nota sui valori con dato ma senza area: solo i motivi presenti; vuota se non ce ne sono. */
export function testoNonDisegnati(conti, anno, locale = "it") {
  const T = tx(locale);
  if (!conti?.totale) return "";
  const parti = Object.keys(T.motivi).filter((k) => conti[k]).map((k) => T.motivi[k](conti[k]));
  const elenco = parti.length > 1 ? `${parti.slice(0, -1).join(", ")}${T.e}${parti.at(-1)}` : parti[0];
  return `${T.nonDisegnati(conti.totale, anno)}${elenco}.`;
}

// ── Tabelle equivalenti ─────────────────────────────────────────────────────

const lang = (l, locale) => (l && l !== locale ? ` lang="${esc(l)}"` : "");
const cella = (v, format, fmt, T) => (v == null ? `<span class="dcl-ds-nodata">${T.noData}</span>` : esc(fmt(v, format)));

/**
 * Tabella con didascalia in un contenitore che scorre anche da tastiera. Il punto
 * di focus è la didascalia: con il focus sul contenitore il lettore di schermo
 * legge tutte le righe (1475 nella mappa), da qui le frecce lo scorrono lo stesso.
 */
export function tabella({ caption, heads, rows, cls = "" }) {
  return `<div class="dcl-table-frame dcl-ds-table${cls}"><div class="dcl-table-scroll" tabindex="-1" role="region" aria-label="${esc(caption)}"><table class="dcl-table"><caption tabindex="0">${esc(caption)}</caption><thead><tr>${heads
    .map(([t, right]) => `<th scope="col"${right ? ' class="dcl-num"' : ""}>${esc(t)}</th>`)
    .join("")}</tr></thead><tbody>${rows.join("")}</tbody></table></div></div>`;
}

export function tabellaSerie(block, locale = "it") {
  const T = tx(locale);
  const fmt = formatter(locale);
  const due = Boolean(block.secondary_label) && block.data.some((d) => d.s != null);
  // `n` (`secondary_count` nella scheda): paesi della media, solo per la media UE e se lo snapshot li ha.
  const paesi = due && ["Media UE", "EU average"].includes(block.secondary_label) && block.data.some((d) => d.n != null);
  return tabella({
    caption: titoloBlocco(block, null, locale),
    heads: [[block.x_label || T.anno], [block.y_label, true], ...(due ? [[block.secondary_label, true]] : []), ...(paesi ? [[T.paesiMedia, true]] : [])],
    rows: serieCompleta(block.data).data.map((p) => `<tr><th scope="row">${p.x}</th><td class="dcl-num">${cella(p.y, block.y_format, fmt, T)}</td>${due ? `<td class="dcl-num">${cella(p.s, block.y_format, fmt, T)}</td>` : ""}${paesi ? `<td class="dcl-num">${cella(p.n, "num", fmt, T)}</td>` : ""}</tr>`),
  });
}

export function tabellaClassifica(block, scelto, locale = "it") {
  const T = tx(locale);
  const fmt = formatter(locale);
  const { anno } = annoBlocco(block, scelto);
  const righe = eClassificaPerAnno(block) ? block.data.filter((r) => r.year === anno) : block.data;
  // Periodo del confronto: colonna presente solo se il dato c'è in ogni riga.
  const periodi = righe.length > 0 && righe.every((r) => r.first_year != null && r.last_year != null);
  return tabella({
    caption: titoloBlocco(block, scelto, locale),
    heads: [[T.posizione], [block.dimension_label], [block.measure_label, true], ...(anno != null ? [[T.anno, true]] : []), ...(periodi ? [[T.periodo, true]] : [])],
    rows: righe.map((r, i) => `<tr><td>${i + 1}</td><th scope="row"${lang(block.dimension_lang ?? "it", locale)}>${esc(r.label)}</th><td class="dcl-num">${cella(r.value, block.measure_format, fmt, T)}</td>${anno != null ? `<td class="dcl-num">${anno}</td>` : ""}${periodi ? `<td class="dcl-num">${r.first_year}–${r.last_year}</td>` : ""}</tr>`),
  });
}

/**
 * Composizione: una riga per anno e gruppo, nell'ordine della legenda, con quota e
 * valore. Anno e gruppo sono entrambi intestazioni di riga: scendendo lungo una
 * colonna il lettore di schermo legge tutti e due.
 */
export function tabellaComposizione(block, locale = "it") {
  const T = tx(locale);
  const fmt = formatter(locale);
  const gruppo = String(block.by_label || T.gruppo);
  const ordine = new Map((block.groups || []).map((g, i) => [g, i]));
  const righe = quoteComposizione(block).sort((a, b) => (a.x === b.x ? (ordine.get(a.group) ?? 0) - (ordine.get(b.group) ?? 0) : a.x < b.x ? -1 : 1));
  return tabella({
    cls: ` is-composition${righe.length > 20 ? " is-tall" : ""}`,
    caption: titoloBlocco(block, null, locale),
    heads: [[block.x_label || T.anno], [gruppo.charAt(0).toUpperCase() + gruppo.slice(1)], ...(block.normalize ? [[block.y_label, true]] : []), [block.normalize ? T.valore : block.y_label || T.valore, true]],
    rows: righe.map((r) => `<tr><th scope="row">${esc(r.x)}</th><th scope="row"${lang(block.dimension_lang ?? "it", locale)}>${esc(r.group)}</th>${block.normalize ? `<td class="dcl-num">${cella(r.quota, "pct", fmt, T)}</td>` : ""}<td class="dcl-num">${cella(r.y, block.y_format, fmt, T)}</td></tr>`),
  });
}

/** Le 20 regioni della mappa, con codice, valore e classe (province autonome sommate). */
export function tabellaRegioni(block, locale = "it") {
  return tabellaMappa(modelloBlocco(block), { ...opzioniMappa(block, { fmt: formatter(locale) }), titolo: titoloBlocco(block, null, locale) });
}

/** Alternativa testuale in HTML di linee, barre e composizioni; quella delle mappe è in choropleth-map.js. */
export function alternativaBlocco(block, scelto, locale = "it") {
  const T = tx(locale);
  const fmt = formatter(locale);
  const di = (campo) => (block._it?.has(campo) ? `<span lang="it">${esc(block[campo])}</span>` : esc(block[campo]));
  const marca = lang(block.dimension_lang ?? "it", locale);
  const voce = (v) => (marca ? `<span${marca}>${esc(v)}</span>` : esc(v));
  let testo = "";
  if (block.type === "series") {
    const estremi = (campo, nome) => {
      const punti = block.data.filter((p) => p[campo] != null);
      if (punti.length < 2) return "";
      const [a, b] = [punti[0], punti.at(-1)];
      return T.altSerie(di(nome), fmt(a[campo], block.y_format), a.x, fmt(b[campo], block.y_format), b.x);
    };
    testo = [estremi("y", "y_label"), block.secondary_label ? estremi("s", "secondary_label") : ""].filter(Boolean).join(" ");
  } else if (block.type === "composition" && block.data.length) {
    const anno = block.data.map((d) => d.x).reduce((a, b) => (a > b ? a : b));
    const righe = quoteComposizione(block).filter((d) => d.x === anno && d.y != null).sort((a, b) => b.y - a.y);
    testo = T.altQuote(anno, righe.map((d) => `${voce(d.group)} ${block.normalize && d.quota != null ? fmt(d.quota, "pct") : fmt(d.y, block.y_format)}`).join("; "));
  } else if (block.type === "ranking") {
    const { anno } = annoBlocco(block, scelto);
    const righe = eClassificaPerAnno(block) ? block.data.filter((r) => r.year === anno) : block.data;
    if (righe.length > 1) testo = T.altPrimi(voce(righe[0].label), fmt(righe[0].value, block.measure_format), voce(righe.at(-1).label), fmt(righe.at(-1).value, block.measure_format));
  }
  return testo && `${testo} ${T.altTabella}`;
}

// Codici paese di Eurostat diversi da ISO 3166.
const ISO = { EL: "GR", UK: "GB" };
export function nomePaese(codice, locale = "it") {
  return new Intl.DisplayNames([locale], { type: "region", fallback: "code" }).of(ISO[codice] ?? codice);
}

/** Tutte le aree disegnate: codice, nome, paese e valore (`undefined` = nessun dato). */
export function righeNuts3(block, nuts3, locale = "it") {
  const valori = valoriPerCodice(block.data);
  return areeNuts3(nuts3)
    .map(({ properties: { id, na } }) => ({ id, na, paese: id.slice(0, 2), nome: nomePaese(id.slice(0, 2), locale), value: valori.get(id) }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

export function tabellaNuts3(block, righe, locale = "it") {
  const T = tx(locale);
  const fmt = formatter(locale);
  return tabella({
    cls: " is-tall",
    caption: titoloBlocco(block, null, locale),
    heads: [[T.codice], [T.area], [T.paese], [block.measure_label || T.valore, true]],
    // Nomi delle aree nella lingua locale: la geometria non dichiara quale, quindi nessun `lang`.
    rows: righe.map((r) => `<tr><td class="dcl-mono">${esc(r.id)}</td><th scope="row">${esc(r.na)}</th><td>${esc(r.nome)}</td><td class="dcl-num">${cella(r.value, block.measure_format, fmt, T)}</td></tr>`),
  });
}

export function filtraNuts3(righe, testo, paese) {
  const q = String(testo ?? "").trim().toLocaleLowerCase("it");
  return righe.filter((r) => (!paese || r.paese === paese) && (!q || [r.id, r.na, r.nome].some((s) => String(s).toLocaleLowerCase("it").includes(q))));
}

/** Celle delle KPI come HTML. */
export function kpiHtml(block, scelto, locale = "it") {
  const fmt = formatter(locale);
  return `<div class="dcl-grid-3 dcl-ds-kpis">${celleKpi(block, scelto)
    .map((c) => `<div class="dcl-ds-kpi"><h3${lang(c.lang, locale)}>${esc(c.label)}</h3><div class="dcl-ds-kpi-value">${esc(fmt(c.value, c.format))}</div></div>`)
    .join("")}</div>`;
}

/** Tabella equivalente di un blocco; per i NUTS 3 la costruisce il browser (serve la geometria). */
export function tabellaBlocco(block, scelto, locale = "it") {
  if (block.type === "series") return tabellaSerie(block, locale);
  if (block.type === "ranking") return tabellaClassifica(block, scelto, locale);
  if (block.type === "composition") return tabellaComposizione(block, locale);
  if (block.type === "map" && block.level !== "nuts3") return tabellaRegioni(block, locale);
  return "";
}

/** Avviso «Anno mostrato» quando il blocco non ha l'anno scelto; stringa vuota altrimenti. */
export function avvisoAnno(block, scelto, locale = "it") {
  const T = tx(locale);
  const { anno, diverso } = annoBlocco(block, scelto);
  if (!segueSelezione(block) || !diverso) return "";
  const livello = block.type === "kpi" ? T.livelloKpi : T.livelli[block._dimensione ?? block.dimension_label] ?? T.livelloAltro;
  return T.annoMostrato(anno, scelto, livello);
}

/** Blocco nella lingua della pagina; `_dimensione` resta italiana e sceglie il nome del livello. */
export const bloccoLocale = (block, locale = "it") => ({ ...localizeBlock(block, locale), _dimensione: block.dimension_label });

// ── Browser ─────────────────────────────────────────────────────────────────

/** Schede «Grafico / Tabella equivalente» con frecce, Inizio e Fine. */
function montaSchede(frame, onShow) {
  const tabs = [...frame.querySelectorAll("[role=tab]")];
  if (!tabs.length) return;
  const mostra = (tab) => {
    for (const t of tabs) {
      const sel = t === tab;
      t.setAttribute("aria-selected", String(sel));
      t.tabIndex = sel ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !sel;
    }
    onShow();
  };
  frame.querySelector("[role=tablist]").hidden = false;
  let attesa = 0;
  for (const t of tabs) {
    t.addEventListener("click", () => mostra(t));
    t.addEventListener("keydown", (e) => {
      // Dalla scheda selezionata: con frecce ravvicinate il focus può non averla ancora raggiunta.
      const i = tabs.findIndex((x) => x.getAttribute("aria-selected") === "true");
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      const next = tabs[(to + tabs.length) % tabs.length];
      mostra(next);
      // Stato e focus nello stesso istante: NVDA con Chrome annuncia la scheda due volte.
      // Il focus arriva dopo, e solo se nel frattempo è rimasto sulle schede.
      clearTimeout(attesa);
      attesa = setTimeout(() => {
        if (tabs.includes(next.ownerDocument.activeElement)) next.focus();
      }, 150);
    });
  }
  mostra(tabs[0]);
}

function montaTabellaNuts3(host, block, nuts3, locale) {
  const T = tx(locale);
  const righe = righeNuts3(block, nuts3, locale);
  const paesi = [...new Map(righe.map((r) => [r.paese, r.nome]))].sort((a, b) => a[1].localeCompare(b[1], locale));
  host.innerHTML = `<div class="dcl-ds-filters"><label>${T.cerca}<input type="search" autocomplete="off"></label><label>${T.paese}<select><option value="">${T.tutti}</option>${paesi.map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join("")}</select></label></div><p class="dcl-mono-11" role="status"></p><div data-righe></div>`;
  const [input, select] = [host.querySelector("input"), host.querySelector("select")];
  const aggiorna = () => {
    const scelte = filtraNuts3(righe, input.value, select.value);
    host.querySelector("[role=status]").textContent = T.righe(num(scelte.length, locale), num(righe.length, locale));
    host.querySelector("[data-righe]").innerHTML = tabellaNuts3(block, scelte, locale);
  };
  input.addEventListener("input", aggiorna);
  select.addEventListener("change", aggiorna);
  aggiorna();
}

/**
 * Disegna i grafici e collega selettore, schede e tabelle.
 * `geo`: geometrie caricate dalla pagina, che ne dichiara la provenienza.
 */
export function mountDatasetDetail({ card, geo, plot, d3, html, locale = "it", root = document }) {
  const T = tx(locale);
  const fmt = formatter(locale);
  const select = root.querySelector("[data-ds-year]");
  const live = root.querySelector("[data-ds-live]");
  const frames = card.blocks.map((block, i) => ({ block: bloccoLocale(block, locale), raw: block, el: root.querySelector(`[data-ds-block="${i}"]`) })).filter((f) => f.el);
  const fonte = card.source || card.source_id || "";
  const scelto = () => (select ? Number(select.value) : null);

  const disegna = ({ block, raw, el }) => {
    const host = el.querySelector("[data-ds-chart]");
    if (!host || host.closest("[hidden]")) return;
    // La mappa si adatta da sola a larghezza e tema: si disegna una volta.
    if (raw.type === "map" && host.childElementCount) return;
    const width = Math.floor(host.clientWidth);
    if (!width) return;
    const { anno } = annoBlocco(block, scelto());
    // Titolo, nota e copertura stanno nella cornice: al renderer solo il grafico.
    const nudo = { ...raw, title: "", title_en: "", note: "", note_en: "" };
    if (raw.type === "series") {
      nudo.data = serieCompleta(raw.data).data;
      // Margine dall'etichetta più lunga: con 76 px «2.000.000 mln €» era tagliata.
      const lunga = Math.max(...raw.data.map((p) => fmt(p.y, raw.y_format).length));
      nudo.margin_left = Math.max(48, Math.round(12 + lunga * 6.2));
    }
    host.replaceChildren(html`${renderBlock(nudo, { html, plot, width, fmt, geo, d3, anno: segueSelezione(raw) ? anno : null, locale, cornice: true, id: el.querySelector("h2").id, fonte })}`);
    if (raw.type === "map") {
      if (host.querySelector(".dcl-choropleth")) montaMappa(el, modelloBlocco(raw, geo?.nuts3), opzioniMappa(block, { fmt, fonte }));
      return;
    }
    for (const svg of host.querySelectorAll("svg:not([aria-hidden])")) {
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", titoloBlocco(block, scelto(), locale));
    }
  };

  const aggiornaAnno = () => {
    const annunci = [];
    for (const f of frames.filter((x) => segueSelezione(x.raw))) {
      const { block, el } = f;
      el.querySelector("[data-ds-title]").textContent = titoloBlocco(block, scelto(), locale);
      const avviso = avvisoAnno(block, scelto(), locale);
      const p = el.querySelector("[data-ds-year-note]");
      p.textContent = avviso;
      p.hidden = !avviso;
      if (avviso) annunci.push(avviso);
      const kpi = el.querySelector("[data-ds-kpi]");
      if (kpi) kpi.innerHTML = kpiHtml(block, scelto(), locale);
      const tab = el.querySelector("[data-ds-table]");
      if (tab) tab.innerHTML = tabellaClassifica(block, scelto(), locale);
      const alt = el.querySelector("[data-ds-alt]");
      if (alt) alt.innerHTML = alternativaBlocco(block, scelto(), locale);
      const cop = el.querySelector("[data-ds-coverage-year]");
      if (cop) cop.hidden = Number(cop.dataset.dsCoverageYear) !== annoBlocco(block, scelto()).anno;
      disegna(f);
    }
    live.textContent = [...new Set(annunci)].join(" ") || T.annoScelto(scelto());
  };

  for (const f of frames) {
    if (f.raw.type === "map" && f.raw.level === "nuts3" && geo?.nuts3) montaTabellaNuts3(f.el.querySelector("[data-ds-table]"), f.block, geo.nuts3, locale);
    montaSchede(f.el, () => disegna(f));
    disegna(f);
  }
  if (select) {
    select.disabled = false;
    select.addEventListener("change", aggiornaAnno);
  }

  // Ridisegno quando cambia la larghezza della colonna o il tema.
  const ridisegna = () => frames.forEach(disegna);
  if (typeof ResizeObserver === "function" && frames.length) {
    let larghezza = frames[0].el.clientWidth;
    new ResizeObserver(() => {
      const w = frames[0].el.clientWidth;
      if (w === larghezza) return;
      larghezza = w;
      requestAnimationFrame(ridisegna);
    }).observe(frames[0].el);
  }
  if (typeof matchMedia === "function") matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", ridisegna);
  return { frames, ridisegna };
}

/**
 * Citazione: aggiunge la data di consultazione (solo nel browser) e copia. Con
 * gli appunti negati annuncia l'errore e seleziona il testo, mai «Copiato».
 */
export function mountCitation({ locale = "it", root = document, clipboard = globalThis.navigator?.clipboard, now = new Date() } = {}) {
  const box = root.querySelector("[data-ds-cite]");
  if (!box) return;
  const text = box.querySelector("[data-ds-cite-text]");
  const button = box.querySelector("button");
  const status = box.querySelector("[role=status]");
  // Unica data del browser, nel fuso di chi legge; pipeline e snapshot sono in UTC (dataEstesa).
  const quando = new Intl.DateTimeFormat(intlLocale(locale), { day: "numeric", month: "long", year: "numeric" }).format(now);
  text.append(` ${box.dataset.accessed} ${quando}.`);
  button.hidden = false;
  const label = button.querySelector("span");
  const copia = label.textContent;
  let timer = 0;
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    try {
      await clipboard.writeText(text.textContent.replace(/\s+/g, " ").trim());
      button.classList.add("is-copied");
      label.textContent = box.dataset.copied;
      // Spazio finale alternato: a ogni pressione il testo cambia e viene annunciato di nuovo.
      status.textContent = box.dataset.copied + (status.textContent === box.dataset.copied ? "\u00a0" : "");
      timer = setTimeout(() => {
        button.classList.remove("is-copied");
        label.textContent = copia;
        status.textContent = "";
      }, 2000);
    } catch {
      button.classList.remove("is-copied");
      label.textContent = copia;
      status.textContent = box.dataset.failed;
      const doc = text.ownerDocument;
      const selection = doc.defaultView.getSelection();
      selection.removeAllRanges();
      const range = doc.createRange();
      range.selectNodeContents(text);
      selection.addRange(range);
    }
  });
}
