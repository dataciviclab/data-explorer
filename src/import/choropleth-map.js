/**
 * choropleth-map.js — mappa coropletica del sito, trasposta da
 * `ItalyChoroplethMap.tsx` (platform-prototype): cornice con graticola e
 * ispettore, legenda verticale con i conteggi, massimo, minimo e copertura,
 * filtro per macroarea, tabella ordinabile, «Fonte e metodo».
 *
 * Un solo componente per le pagine dei dataset e per Visualizzazioni. Funzioni
 * pure che restituiscono HTML, usabili al build e nel browser, e `montaMappa`,
 * che collega filtro, selezione e ordinamento a un HTML già presente. Nessuna
 * dipendenza e nessun file caricato: geometria e valori li passa la pagina.
 *
 * Interfaccia:
 *   1. `modelloRegioni(valori)` dalle 20 regioni e da una `Map` codice ISTAT → valore
 *      (`valoriRegioni(righe)` la ricava dai nomi delle fonti), oppure
 *      `modelloMappa({ aree, valori })` per altri territori;
 *   2. `vistaMappa`, `filtroMacroaree`, `tabellaMappa`, `barraMappa`, `metodoMappa`;
 *   3. `montaMappa(radice, modello, opzioni)`.
 *
 * Nessun dato imputato: un'area senza valore è tratteggiata, lo zero ha la sua
 * classe di colore ed è dichiarato.
 */
import { num } from "./format-utils.js";
import { buildRegLookup, normalizzaReg } from "./geo-utils.js";
import { icon } from "./icons.js";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Testi del prototipo nelle due lingue.
export const TESTO_MAPPA = {
  it: {
    mappa: "Mappa", tabella: "Tabella equivalente", vista: "Vista mappa o tabella equivalente",
    riferimento: "Riferimento", unita: "Unità", copertura: "Copertura", regioni: "regioni", aree: "aree",
    filtro: "Filtra per macroarea", macroarea: "Macroarea", tutte: "Tutte",
    suggerimento: "Passa il cursore, fai clic o usa Tab su una regione per codice ISTAT, valore, unità, periodo e fonte.",
    suggerimentoAree: "Passa il cursore o fai clic su un'area per codice, valore, periodo e fonte. Da tastiera: seleziona la mappa e scorri le aree con le frecce.",
    esatto: "Esatto", assente: "Dato non disponibile", zero: "Zero effettivo",
    legenda: (n) => (n === 1 ? "Legenda (1 classe)" : `Legenda (${n} classi quantili)`),
    nRegioni: "reg.", nAree: "aree",
    massimo: "Valore massimo", minimo: "Valore minimo", coperte: "Regioni coperte", coperteAree: "Aree coperte",
    pari: (n) => `e ${n === 1 ? "un'altra" : `altre ${n}`} a pari valore`,
    regione: "Regione", valore: "Valore", classe: "Classe / stato",
    mappaDi: (m, p, f) => `Mappa coropleta delle 20 regioni italiane per ${m} (${p}, fonte ${f})`,
    mappaAree: (m, p, f) => `Mappa coropleta per ${m} (${p}, fonte ${f})`,
    metodo: "Fonte e metodo", fonte: "Fonte originale", pipeline: "Pipeline DataCivicLab", licenza: "Licenza dati",
    periodo: "Riferimento dati / Aggiornamento", geometria: "Geometria", nota: "Nota metodologica",
    alternativa: ({ misura, periodo, unita, fonte, n, tot, livello, max, min }) => `Coropleta per «${misura}» (${[periodo, unita, `fonte ${fonte}`].filter(Boolean).join(", ")}): ${n} ${livello} coperte su ${tot}. Valore massimo: ${max}; valore minimo: ${min}.`,
  },
  en: {
    mappa: "Map", tabella: "Equivalent table", vista: "Map or equivalent table view",
    riferimento: "Period", unita: "Unit", copertura: "Coverage", regioni: "regions", aree: "regions",
    filtro: "Filter by macro-area", macroarea: "Macro-area", tutte: "All",
    suggerimento: "Hover, click, or Tab onto any region for ISTAT code, value, unit, period, and source.",
    suggerimentoAree: "Hover or click any region for code, value, period, and source. By keyboard: select the map and use the arrow keys to move between regions.",
    esatto: "Exact", assente: "Data not available", zero: "Actual zero",
    legenda: (n) => (n === 1 ? "Legend (1 class)" : `Legend (${n} quantile classes)`),
    nRegioni: "reg.", nAree: "reg.",
    massimo: "Highest value", minimo: "Lowest value", coperte: "Covered regions", coperteAree: "Covered regions",
    pari: (n) => `and ${n} more with the same value`,
    regione: "Region", valore: "Value", classe: "Class / status",
    mappaDi: (m, p, f) => `Choropleth map of the 20 Italian regions for ${m} (${p}, source ${f})`,
    mappaAree: (m, p, f) => `Choropleth map for ${m} (${p}, source ${f})`,
    metodo: "Source & method", fonte: "Original source", pipeline: "DataCivicLab pipeline", licenza: "Data licence",
    periodo: "Data period / Update", geometria: "Geometry", nota: "Methodological note",
    alternativa: ({ misura, periodo, unita, fonte, n, tot, livello, max, min }) => `Choropleth for “${misura}” (${[periodo, unita, `source ${fonte}`].filter(Boolean).join(", ")}): ${n} of ${tot} ${livello} covered. Highest value: ${max}; lowest value: ${min}.`,
  },
};
export const testoMappa = (locale) => TESTO_MAPPA[locale] ?? TESTO_MAPPA.it;

// ── Territori ───────────────────────────────────────────────────────────────

export const MACROAREE = {
  NO: { it: "Nord-Ovest", en: "North-West" },
  NE: { it: "Nord-Est", en: "North-East" },
  CE: { it: "Centro", en: "Center" },
  SU: { it: "Sud", en: "South" },
  IS: { it: "Isole", en: "Islands" },
};

/** Le 20 regioni: codice ISTAT, NUTS 2, nome, macroarea e nome nei confini ISTAT se diverso. */
export const REGIONI = [
  ["01", "ITC1", "Piemonte", "NO"], ["02", "ITC2", "Valle d'Aosta", "NO", "Valle d'Aosta/Vallée d'Aoste"],
  ["03", "ITC4", "Lombardia", "NO"], ["04", "ITH1/ITH2", "Trentino-Alto Adige", "NE", "Trentino-Alto Adige/Südtirol"],
  ["05", "ITH3", "Veneto", "NE"], ["06", "ITH4", "Friuli-Venezia Giulia", "NE"], ["07", "ITC3", "Liguria", "NO"],
  ["08", "ITH5", "Emilia-Romagna", "NE"], ["09", "ITI1", "Toscana", "CE"], ["10", "ITI2", "Umbria", "CE"],
  ["11", "ITI3", "Marche", "CE"], ["12", "ITI4", "Lazio", "CE"], ["13", "ITF1", "Abruzzo", "SU"],
  ["14", "ITF2", "Molise", "SU"], ["15", "ITF3", "Campania", "SU"], ["16", "ITF4", "Puglia", "SU"],
  ["17", "ITF5", "Basilicata", "SU"], ["18", "ITF6", "Calabria", "SU"], ["19", "ITG1", "Sicilia", "IS"], ["20", "ITG2", "Sardegna", "IS"],
].map(([id, nuts2, nome, gruppo, istat = nome]) => ({ id, nuts2, nome, gruppo, istat, codice: `ISTAT ${id} · ${nuts2}` }));

/** Codice ISTAT → valore, dai nomi delle fonti: stesso abbinamento delle altre mappe del sito. */
export function valoriRegioni(righe) {
  const lookup = buildRegLookup(righe, "region", "value", undefined, {}, REGIONI.map((r) => r.istat));
  return new Map(REGIONI.map((r) => [r.id, lookup.get(normalizzaReg(r.istat))]).filter(([, v]) => typeof v === "number"));
}

/** Codice ISTAT di una geometria regionale: dal codice del file, altrimenti dal nome. */
export const codiceRegione = ({ COD_REG, DEN_REG }) =>
  COD_REG != null ? String(COD_REG).padStart(2, "0") : REGIONI.find((r) => normalizzaReg(r.istat) === normalizzaReg(String(DEN_REG)))?.id;

// ── Classi e modello ────────────────────────────────────────────────────────

/** Quantili interni di `n` classi: interpolazione lineare, come la scala `quantile` di Plot. */
function quantili(valori, n) {
  const v = [...valori].sort((a, b) => a - b);
  return Array.from({ length: n - 1 }, (_, k) => {
    const h = (v.length - 1) * ((k + 1) / n);
    const i = Math.floor(h);
    return v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (h - i);
  });
}

/**
 * Classi di colore di una mappa: quantili sui valori delle aree disegnate, una
 * classe per ogni colore della scala. Con molti valori uguali, o meno valori che
 * colori, alcune classi resterebbero vuote: si tolgono, e i colori rimasti si
 * distribuiscono su tutta la scala. `equilibrate`: ogni classe ha all'incirca lo
 * stesso numero di aree (uno di scarto, o il 10%).
 */
export function classiMappa(valori, colori) {
  const soglie = [];
  for (const t of valori.length ? quantili(valori, colori.length) : []) {
    if (valori.some((v) => v < t && !(v < soglie.at(-1)))) soglie.push(t);
  }
  const n = soglie.length + 1;
  const range = Array.from({ length: n }, (_, i) => colori[Math.round((n > 1 ? i / (n - 1) : 0.5) * (colori.length - 1))]);
  const quante = range.map((_, i) => valori.filter((v) => !(v < soglie[i - 1]) && !(v >= soglie[i])).length);
  const media = valori.length / n;
  const equilibrate = n > 1 && quante.every((q) => Math.abs(q - media) <= Math.max(1, media * 0.1));
  return { soglie, range, equilibrate };
}

const COLORI = [1, 2, 3, 4, 5, 6, 7].map((n) => `var(--dcl-seq-${n})`);

/**
 * Dati della mappa. `aree`: `{ id, nome, codice, gruppo? }`; `valori`: `Map` id →
 * numero (assente = nessun dato). Restituisce aree con classe, colore e posizione
 * (a pari valore, stessa posizione), classi con estremi e conteggio, massimo e minimo.
 */
export function modelloMappa({ aree, valori }) {
  const noti = aree.map((a) => valori.get(a.id)).filter((v) => typeof v === "number");
  const { soglie, range, equilibrate } = classiMappa(noti, COLORI);
  const classeDi = (v) => soglie.filter((t) => v >= t).length;
  const ordine = [...noti].sort((a, b) => b - a);
  const estremi = [ordine.at(-1), ...soglie, ordine[0]];
  const posizioni = new Map();
  ordine.forEach((v, i) => { if (!posizioni.has(v)) posizioni.set(v, i + 1); });
  const righe = aree.map((a) => {
    const valore = valori.get(a.id);
    if (typeof valore !== "number") return { ...a, valore: null, classe: null, colore: null, posizione: null };
    const classe = classeDi(valore);
    return { ...a, valore, classe, colore: range[classe], posizione: posizioni.get(valore) };
  });
  const estremo = (v) => righe.filter((r) => r.valore === v);
  return {
    aree: righe,
    classi: noti.length ? range.map((colore, i) => ({ da: estremi[i], a: estremi[i + 1], colore, n: righe.filter((r) => r.classe === i).length })) : [],
    equilibrate,
    coperte: noti.length,
    totale: aree.length,
    massimo: estremo(ordine[0]),
    minimo: estremo(ordine.at(-1)),
  };
}

export const modelloRegioni = (valori) => modelloMappa({ aree: REGIONI, valori });

// ── Geometria ───────────────────────────────────────────────────────────────

/** Proiezione del prototipo per l'Italia: equirettangolare, calibrata a 42°N. */
export const proiettaItalia = (lon, lat) => [46 + (lon - 6.6) * 24, 32 + (47.15 - lat) * 32];
export const RIQUADRO_ITALIA = [364, 408];

/**
 * Tracciati SVG per area dai confini in GeoJSON, senza semplificarli: si
 * arrotonda al decimo di unità (meno di mezzo pixel), uguale per due aree vicine,
 * e si tolgono i punti ripetuti. Un'area può avere più geometrie (le isole).
 */
export function tracciati(features, proietta, idDi) {
  const uno = (v) => Math.round(v * 10) / 10;
  const out = {};
  for (const f of features) {
    const id = idDi(f);
    const { type, coordinates } = f.geometry;
    for (const anello of type === "MultiPolygon" ? coordinates.flat() : coordinates) {
      const punti = [];
      for (const [lon, lat] of anello) {
        const p = proietta(lon, lat).map(uno).join(" ");
        if (p !== punti.at(-1)) punti.push(p);
      }
      if (punti.length > 3) out[id] = `${out[id] ?? ""}M${punti.slice(0, -1).join("L")}Z`;
    }
  }
  return out;
}

const graticola = () => {
  const uno = (v) => Number(v.toFixed(1));
  const paralleli = [46, 42, 38].map((lat) => {
    const y = uno(proiettaItalia(6.6, lat)[1]);
    return `<line x1="36" y1="${y}" x2="41" y2="${y}"></line><text x="32" y="${uno(y + 3)}" text-anchor="end">${lat}°N</text>`;
  });
  const meridiani = [8, 12, 16].map((lon) => {
    const x = uno(proiettaItalia(lon, 47.15)[0]);
    return `<line x1="${x}" y1="19" x2="${x}" y2="25"></line><text x="${x}" y="14" text-anchor="middle">${lon}°E</text>`;
  });
  return `<g class="dcl-map-graticule" aria-hidden="true">${paralleli.join("")}${meridiani.join("")}</g>`;
};

// ── HTML ────────────────────────────────────────────────────────────────────

/**
 * Opzioni comuni alle viste:
 *   `id`        identificatore unico nella pagina;
 *   `formato`   valore → testo, lo stesso di tabella e legenda;
 *   `esatto`    valore → testo per esteso, o `""` se `formato` non arrotonda;
 *   `misura`, `periodo`, `fonte`, `unita`, `titolo`  testi della pagina (`fonte` senza HTML);
 *   `marca`     lingua di `misura` e `unita` se diversa da quella della pagina;
 *   `locale`.
 */
const inChiaro = (r, { formato, locale }) => {
  const T = testoMappa(locale);
  return r.valore === null ? T.assente : `${formato(r.valore)}${r.valore === 0 ? ` (${T.zero})` : ""}`;
};
const marcato = (testo, marca) => (marca && testo ? `<span lang="${marca}">${esc(testo)}</span>` : esc(testo));
/** Unità in HTML: se è il nome della misura, ne ha la lingua. */
const unitaHtml = (o) => marcato(o.unita, o.unita === o.misura ? o.marca : "");
const campione = (colore) => `<span class="dcl-map-swatch${colore ? "" : " is-missing"}"${colore ? ` style="background:${colore}"` : ""} aria-hidden="true"></span>`;

function ispettore(r, m, o) {
  const T = testoMappa(o.locale);
  if (!r) return `<span class="dcl-choropleth-hint">${o.scorri ? T.suggerimentoAree : T.suggerimento}</span>`;
  const esatto = r.valore === null ? "" : o.esatto?.(r.valore) ?? "";
  return `<div><span class="dcl-map-who">${icon("map-pin")}<strong>${esc(r.nome)}</strong><span class="dcl-map-mono">${esc(r.codice)}</span></span>`
    + `<span class="dcl-map-what"><strong>${r.valore === null ? T.assente : esc(o.formato(r.valore))}</strong>${r.valore === 0 ? `<span class="dcl-map-zero">${T.zero}</span>` : ""}${r.posizione ? `<span class="dcl-map-rank">#${num(r.posizione, o.locale)}/${num(m.coperte, o.locale)}</span>` : ""}</span></div>`
    + `<div class="dcl-map-mono"><span>${esatto ? `${T.esatto}: ${esc(esatto)}` : ""}</span><span>${esc(o.periodo)} · ${esc(o.fonte)}</span></div>`;
}

/**
 * Cornice della mappa con ispettore, legenda e riepilogo. `tracciati`: id → `d`;
 * `riquadro`: larghezza e altezza del disegno; `italia`: con la graticola;
 * `scorri`: molte aree, un solo punto di focus e le frecce per scorrerle;
 * `avviso`: dicitura obbligatoria dei confini.
 */
export function vistaMappa(m, o) {
  const T = testoMappa(o.locale);
  const [w, h] = o.riquadro ?? RIQUADRO_ITALIA;
  const trama = `${o.id}-assente`;
  const aree = m.aree.filter((r) => o.tracciati[r.id]).map((r) => {
    const fill = r.colore ?? `url(#${trama})`;
    const nome = o.scorri ? "" : ` tabindex="0" role="button" aria-pressed="false" aria-label="${esc(`${r.nome}, ${r.codice}: ${inChiaro(r, o)}. ${o.periodo}, ${o.fonte}`)}"`;
    return `<path data-area="${esc(r.id)}" d="${o.tracciati[r.id]}"${nome} style="fill:${fill}"></path>`;
  }).join("");
  const svg = o.scorri
    ? `tabindex="0" role="application" aria-label="${esc(`${T.mappaAree(o.misura, o.periodo, o.fonte)}. ${T.suggerimentoAree}`)}"`
    : `role="group" aria-label="${esc(T.mappaDi(o.misura, o.periodo, o.fonte))}"`;
  const mancanti = m.totale - m.coperte;
  const conta = o.scorri ? T.nAree : T.nRegioni;
  const voci = m.classi.map((c, i) => `<button type="button" aria-pressed="false" data-classe="${i}">${campione(c.colore)}<span>${c.da === c.a ? esc(o.formato(c.da)) : `<span>${esc(o.formato(c.da))} –</span> <span>${esc(o.formato(c.a))}</span>`}</span><span>${num(c.n, o.locale)} ${conta}</span></button>`).join("")
    + (mancanti ? `<button type="button" aria-pressed="false" data-classe="assente" class="is-missing">${campione(null)}<span>${T.assente}</span><span>${num(mancanti, o.locale)} ${conta}</span></button>` : "");
  const estremo = (righe) => (righe.length ? `<span>${esc(righe[0].nome)}</span> · <strong>${esc(o.formato(righe[0].valore))}</strong>${righe.length > 1 ? ` ${T.pari(righe.length - 1)}` : ""}` : "—");
  const fatto = (nome, valore) => `<div><dt>${nome}</dt><dd>${valore}</dd></div>`;
  return `<div class="dcl-choropleth${o.scorri ? " is-dense" : ""}"><div class="dcl-map-box"><svg viewBox="0 0 ${w} ${h}" ${svg}><defs><pattern id="${trama}" width="6" height="6" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse"><rect width="6" height="6" class="dcl-map-missing"></rect><line x1="0" y1="0" x2="0" y2="6" class="dcl-map-hatch"></line></pattern></defs>${o.italia === false ? "" : graticola()}<g class="dcl-map-areas"${o.scorri ? ' aria-hidden="true"' : ""}>${aree}</g><path class="dcl-map-ring" aria-hidden="true"></path></svg>`
    + `<div class="dcl-choropleth-inspector" role="status" aria-live="polite">${ispettore(null, m, o)}</div></div>`
    + `<div class="dcl-map-side"><div class="dcl-map-legend" role="group" aria-label="${T.legenda(m.classi.length)}"><div><strong>${T.legenda(m.classi.length)}</strong><span class="dcl-map-mono">${unitaHtml(o)}</span></div><p class="dcl-map-mono">${esc(o.periodo)} · ${esc(o.fonte)}</p><div class="dcl-map-classes">${voci}</div></div>`
    + `<dl class="dcl-map-facts">${fatto(T.massimo, estremo(m.massimo))}${fatto(T.minimo, estremo(m.minimo))}${fatto(o.scorri ? T.coperteAree : T.coperte, `${num(m.coperte, o.locale)} / ${num(m.totale, o.locale)}`)}</dl>${o.avviso ? `<p class="dcl-map-credit">${esc(o.avviso)}</p>` : ""}</div></div>`;
}

/** Riferimento, unità e copertura: la riga sopra la mappa. */
export function barraMappa(m, o) {
  const T = testoMappa(o.locale);
  const voce = (nome, valore) => `<span><strong>${nome}:</strong> ${valore}</span>`;
  return `<div class="dcl-map-meta">${[voce(T.riferimento, esc(o.periodo)), voce(T.unita, unitaHtml(o)), voce(T.copertura, `${num(m.coperte, o.locale)}/${num(m.totale, o.locale)} ${o.scorri ? T.aree : T.regioni}`)].join('<span aria-hidden="true">·</span>')}</div>`;
}

/** Pulsanti delle macroaree; nascosti finché lo script non li collega. */
export function filtroMacroaree(m, o) {
  const T = testoMappa(o.locale);
  const gruppi = Object.keys(MACROAREE).filter((g) => m.aree.some((r) => r.gruppo === g));
  if (gruppi.length < 2) return "";
  const voce = (id, nome, n) => `<button type="button" data-gruppo="${id}" aria-pressed="${id === ""}">${nome} (${n})</button>`;
  return `<div class="dcl-map-filter" role="group" aria-label="${T.filtro}" hidden><span>${T.macroarea}:</span>${voce("", T.tutte, m.totale)}${gruppi.map((g) => voce(g, MACROAREE[g][o.locale] ?? MACROAREE[g].it, m.aree.filter((r) => r.gruppo === g).length)).join("")}</div>`;
}

/** Righe nell'ordine richiesto; le aree senza dato sempre in fondo all'ordine per valore. */
export function ordinaAree(righe, chiave, verso, locale = "it") {
  const s = verso === "asc" ? 1 : -1;
  return [...righe].sort((a, b) => {
    if (chiave === "valore" && (a.valore === null || b.valore === null)) return (a.valore === null) - (b.valore === null) || a.id.localeCompare(b.id);
    const d = chiave === "valore" ? a.valore - b.valore : String(a[chiave]).localeCompare(String(b[chiave]), locale);
    return s * d || a.id.localeCompare(b.id);
  });
}

const righeTabella = (righe, o) => {
  const T = testoMappa(o.locale);
  return righe.map((r) => `<tr><td class="dcl-map-mono">${r.id}</td><th scope="row"${o.locale === "it" ? "" : ' lang="it"'}>${esc(r.nome)}</th><td class="dcl-map-mono">${r.nuts2}</td><td class="dcl-num">${r.valore === null ? `<span class="dcl-ds-nodata">${T.assente}</span>` : `<strong>${esc(o.formato(r.valore))}</strong>`}</td><td class="dcl-map-mono"><span class="dcl-map-state">${campione(r.colore)}${r.valore === null ? T.assente : `#${r.posizione}${r.valore === 0 ? ` · ${T.zero}` : ""}`}</span></td></tr>`).join("");
};

/** Tabella equivalente delle regioni, ordinata per valore; l'ordinamento si attiva con lo script. */
export function tabellaMappa(m, o) {
  const T = testoMappa(o.locale);
  const testa = (chiave, nome, cls = "") => `<th scope="col"${cls} aria-sort="${chiave === "valore" ? "descending" : "none"}"><button type="button" data-ordina="${chiave}">${nome}${icon("arrow-up-down")}</button></th>`;
  return `<div class="dcl-table-scroll dcl-map-table" tabindex="0" role="region" aria-label="${esc(o.titolo)}"><table class="dcl-table"><caption class="dcl-sr-only">${esc(o.titolo)}</caption><thead><tr>${testa("id", "ISTAT")}${testa("nome", T.regione)}<th scope="col">NUTS2</th>${testa("valore", `${T.valore} (${unitaHtml(o)})`, ' class="dcl-num"')}<th scope="col">${T.classe}</th></tr></thead><tbody>${righeTabella(ordinaAree(m.aree, "valore", "desc", o.locale), o)}</tbody></table></div>`;
}

/**
 * Riquadro «Fonte e metodo». `voci`: `{ fonte, pipeline, licenza, periodo,
 * copertura, geometria }` in HTML già pronto, `nomePeriodo` per un'altra etichetta; `note`: HTML di una o più note.
 */
export function metodoMappa(voci, note, locale = "it") {
  const T = testoMappa(locale);
  const righe = ["fonte", "pipeline", "licenza", "periodo", "copertura", "geometria"].filter((k) => voci[k]);
  return `<div class="dcl-map-method"><div class="dcl-map-method-title">${T.metodo}</div><dl>${righe.map((k) => `<div><dt>${(k === "periodo" && voci.nomePeriodo) || T[k]}</dt><dd${["pipeline", "licenza", "periodo"].includes(k) ? ' class="dcl-map-mono"' : ""}>${voci[k]}</dd></div>`).join("")}</dl>${note.length ? `<div class="dcl-map-method-note"><p><strong>${T.nota}:</strong> ${note[0]}</p>${note.slice(1).map((n) => `<p>${n}</p>`).join("")}</div>` : ""}</div>`;
}

/** Alternativa testuale della mappa in HTML, con massimo e minimo. */
export function alternativaMappa(m, o) {
  const T = testoMappa(o.locale);
  if (!m.coperte) return "";
  const estremo = (righe) => `${esc(righe[0].nome)} (${esc(o.formato(righe[0].valore))})${righe.length > 1 ? ` ${T.pari(righe.length - 1)}` : ""}`;
  return T.alternativa({ misura: marcato(o.misura, o.marca), periodo: esc(o.periodo), unita: o.misura.includes(o.unita) ? "" : esc(o.unita), fonte: esc(o.fonte), n: num(m.coperte, o.locale), tot: num(m.totale, o.locale), livello: o.scorri ? T.aree : T.regioni, max: estremo(m.massimo), min: estremo(m.minimo) });
}

// ── Browser ─────────────────────────────────────────────────────────────────

/**
 * Collega mappa, legenda, filtro e tabella presenti in `radice`. Si può
 * richiamare dopo aver ridisegnato la mappa: restituisce `stacca()`, che toglie
 * i collegamenti precedenti. Il filtro scelto si legge dai pulsanti e resta.
 */
export function montaMappa(radice, m, o) {
  const doc = radice.ownerDocument;
  const fine = new (doc.defaultView?.AbortController ?? AbortController)();
  const su = (el, tipo, f) => el.addEventListener(tipo, f, { signal: fine.signal });
  const per = new Map(m.aree.map((r) => [r.id, r]));
  const aree = [...radice.querySelectorAll("[data-area]")];
  const disegnate = new Map(aree.map((a) => [a.dataset.area, a]));
  const box = radice.querySelector(".dcl-choropleth-inspector");
  const anello = radice.querySelector(".dcl-map-ring");
  const filtro = radice.querySelector(".dcl-map-filter");
  const corpo = radice.querySelector(".dcl-map-table tbody");
  let fissata = null, classe = null, classeFissa = null, chiave = "valore", verso = "desc";
  const gruppo = () => filtro?.querySelector('[aria-pressed="true"]')?.dataset.gruppo ?? "";

  const mostra = (id) => {
    const r = per.get(id) ?? null;
    box.innerHTML = ispettore(r, m, o);
    if (r) anello.setAttribute("d", disegnate.get(id).getAttribute("d"));
    else anello.removeAttribute("d");
  };
  const fissa = (id) => {
    fissata = fissata === id ? null : id;
    if (!o.scorri) aree.forEach((a) => a.setAttribute("aria-pressed", String(a.dataset.area === fissata)));
    mostra(fissata ?? id);
  };
  const attenua = () => {
    const g = gruppo();
    const c = classe ?? classeFissa;
    for (const a of aree) {
      const r = per.get(a.dataset.area);
      a.classList.toggle("is-dim", Boolean(g && r.gruppo !== g) || (c !== null && String(r.classe ?? "assente") !== c));
    }
  };
  const elenca = () => {
    if (corpo) corpo.innerHTML = righeTabella(ordinaAree(m.aree.filter((r) => !gruppo() || r.gruppo === gruppo()), chiave, verso, o.locale), o);
  };

  for (const a of aree) {
    const id = a.dataset.area;
    su(a, "mouseenter", () => mostra(id));
    su(a, "mouseleave", () => mostra(fissata));
    su(a, "click", () => fissa(id));
    if (o.scorri) continue;
    su(a, "focus", () => mostra(id));
    su(a, "blur", () => mostra(fissata));
    su(a, "keydown", (e) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      fissa(id);
    });
  }
  const svg = radice.querySelector(".dcl-map-box > svg");
  if (o.scorri && svg) {
    const ids = aree.map((a) => a.dataset.area);
    su(svg, "keydown", (e) => {
      const i = ids.indexOf(fissata);
      const a = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i < 0 ? -1 : i - 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: ids.length - 1 }[e.key];
      if (a === undefined) return;
      e.preventDefault();
      fissata = ids[(a + ids.length) % ids.length];
      mostra(fissata);
    });
  }
  for (const b of radice.querySelectorAll("[data-classe]")) {
    const c = b.dataset.classe;
    for (const t of ["mouseenter", "focus"]) su(b, t, () => { classe = c; attenua(); });
    for (const t of ["mouseleave", "blur"]) su(b, t, () => { classe = null; attenua(); });
    // Anche al tocco, dove il pulsante può non ricevere il focus: la scelta resta.
    su(b, "click", () => {
      classeFissa = classeFissa === c ? null : c;
      classe = null;
      radice.querySelectorAll("[data-classe]").forEach((x) => x.setAttribute("aria-pressed", String(x.dataset.classe === classeFissa)));
      attenua();
    });
  }
  if (filtro) {
    filtro.hidden = false;
    const pulsanti = [...filtro.querySelectorAll("button")];
    for (const b of pulsanti) su(b, "click", () => {
      pulsanti.forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      attenua();
      elenca();
    });
  }
  const ordina = [...radice.querySelectorAll("[data-ordina]")];
  for (const b of ordina) su(b, "click", () => {
    verso = chiave === b.dataset.ordina ? (verso === "asc" ? "desc" : "asc") : b.dataset.ordina === "valore" ? "desc" : "asc";
    chiave = b.dataset.ordina;
    for (const x of ordina) x.closest("th").setAttribute("aria-sort", x === b ? (verso === "asc" ? "ascending" : "descending") : "none");
    elenca();
  });
  attenua();
  if (gruppo()) elenca();
  return { stacca: () => fine.abort() };
}
