/**
 * block-frame.js — cornice dei blocchi (`ChartFrame` del prototipo): titolo con
 * l'anno e data di aggiornamento, viste Grafico o Mappa e Tabella equivalente,
 * alternativa testuale, note, piè con fonte, licenza, data e unità.
 *
 * Una sola cornice per la pagina del dataset (`pages/dataset-page.js`, al build)
 * e per le schede (`pages/data-card.js`, nel browser). I grafici li disegna
 * `mountDatasetDetail`; senza JavaScript resta la tabella.
 */
import { modelloBlocco, opzioniMappa, unitaDi } from "./blocks.js";
import { alternativaMappa, barraMappa, filtroMacroaree, metodoMappa, testoMappa } from "./choropleth-map.js";
import { DETAIL_TEXT, alternativaBlocco, anniSelezionabili, annoBlocco, avvisoAnno, bloccoLocale, dataEstesa, esc, formatter, kpiHtml, segueSelezione, serieCompleta, tabellaBlocco, testoNonDisegnati, titoloBlocco } from "./dataset-detail.js";
import { num } from "./format-utils.js";
import { dicituraConfini, geometria } from "./geometrie.js";
import { icon } from "./icons.js";
import { VALUE_LANG, VALUE_PARTS } from "./value-lang.js";

export { VALUE_LANG };

export const FRAME_TEXT = {
  it: { pipelineRun: "Pipeline eseguita il", source: "Fonte", license: "Licenza", declared: "(dichiarata, non verificata)", notDeclared: "non dichiarata", updated: "Agg.", unit: "Unità", alternative: "Alternativa testuale", partial: "Copertura parziale", run: "pipeline eseguita il", periodRun: "Riferimento dati / Esecuzione pipeline", real: "Dati reali dalle pipeline DataCivicLab" },
  en: { pipelineRun: "Pipeline run on", source: "Source", license: "Licence", declared: "(declared, not verified)", notDeclared: "not declared", updated: "Upd.", unit: "Unit", alternative: "Text alternative", partial: "Partial coverage", run: "pipeline run on", periodRun: "Data period / Pipeline run", real: "Real data from DataCivicLab pipelines" },
};

/**
 * Valore nella sua lingua: `lang` se diversa da quella della pagina, e le
 * porzioni in un'altra lingua marcate a parte (VALUE_PARTS). `null` =
 * identificatore tecnico, mai marcato.
 */
export function valoreMarcato(value, base, parts, locale) {
  const wrap = (html, l, around) => (l && l !== around ? `<span lang="${l}">${html}</span>` : html);
  const inner = base ?? locale;
  let rest = String(value);
  let out = "";
  for (const [text, l] of parts ?? []) {
    const i = rest.indexOf(text);
    if (i < 0) continue;
    out += esc(rest.slice(0, i)) + wrap(esc(text), l, inner);
    rest = rest.slice(i + text.length);
  }
  return wrap(out + esc(rest), base, locale);
}

const L = (lang) => (lang ? ` lang="${lang}"` : "");

/** Fonte e licenza della scheda in HTML, nella loro lingua. `lingua`: campo → lingua dichiarata. */
export function provenienza(card, locale, lingua = VALUE_LANG[card.slug] ?? {}) {
  const T = FRAME_TEXT[locale];
  const parti = VALUE_PARTS[card.slug] ?? {};
  const fonte = card.source ? valoreMarcato(card.source, lingua.source, parti.source, locale) : esc(card.source_id || "—");
  return {
    fonte,
    fonteLink: card.source_url ? `<a class="dcl-inline-link" href="${esc(card.source_url)}">${fonte}${icon("external-link")}</a>` : fonte,
    licenza: card.license ? `${valoreMarcato(card.license, lingua.license, parti.license, locale)} ${T.declared}` : T.notDeclared,
  };
}

/** Nota sulla media UE: solo per i blocchi che la mostrano. */
const mostraMediaUe = (block) => (block.type === "series" && block.secondary_label === "Media UE") || (block.type === "kpi" && block.items.some((i) => /media UE/.test(i.label)));

/** Unità del blocco per il piè della cornice, in HTML; vuota per gli indicatori, che ne hanno una ciascuno. */
function unitaBlocco(block, locale) {
  if (block.type === "kpi") return "";
  if (block.type === "composition" && block.normalize) return "%";
  const campo = block.type === "series" || block.type === "composition" ? "y_label" : "measure_label";
  const unita = unitaDi(block[campo], block.type === "series" || block.type === "composition" ? block.y_format : block.measure_format, locale);
  return unita === block[campo] && block._it?.has(campo) ? `<span lang="it">${esc(unita)}</span>` : esc(unita);
}

/**
 * Cornice di un blocco. `ctx`: `{ card, scelto, locale, copertura, geometrie, prov }`,
 * con `copertura` per blocco da `scripts/dataset-page-data.mjs` (serve ai NUTS 3) e
 * `prov` da `provenienza`.
 */
function cornice(raw, i, ctx) {
  const { card, scelto, locale, copertura, geometrie, prov } = ctx;
  const T = FRAME_TEXT[locale];
  const D = DETAIL_TEXT[locale];
  const block = bloccoLocale(raw, locale);
  const id = `dcl-ds-${i}`;
  const segue = segueSelezione(raw);
  const anno = annoBlocco(raw, scelto).anno;
  const cop = copertura[i];
  // Geometria senza voce in geometrie.js: la mappa non si mostra (blocks.js), gli altri blocchi restano.
  if (raw.type === "map" && !geometria(geometrie[raw.level ?? "regioni"])) return "";
  const mappa = raw.type === "map" ? (raw.level === "nuts3" ? cop?.modello : modelloBlocco(raw)) : null;
  const sub = [];
  if (raw.type === "map" && scelto != null) sub.push(D.annoFisso(raw.year));
  if (cop?.italia) sub.push(D.coperturaItalia(cop.italia.n, cop.italia.tot, cop.anno));

  const note = [];
  if (block.note) note.push([esc(block.note), L(block._it?.has("note") ? "it" : "")]);
  if (mostraMediaUe(raw)) note.push([D.media]);
  if (raw.type === "series") {
    const { vuoti } = serieCompleta(raw.data);
    if (vuoti.length) note.push([D.anniVuoti(vuoti.join(", "))]);
  }
  // Classifiche di aree NUTS 3: copertura dell'anno della mappa, l'unico per cui
  // lo snapshot contiene tutte le aree.
  const nuts3 = copertura.find((c) => c?.italia);
  if (raw.type === "ranking" && nuts3) {
    const testo = D.copertura(num(nuts3.n, locale), num(nuts3.tot, locale), nuts3.anno);
    note.push([testo, segue ? ` data-ds-coverage-year="${nuts3.anno}"${anno === nuts3.anno ? "" : " hidden"}` : ""]);
    note.push([`${D.soloConDato}${raw.year == null ? ` ${D.aumenti}` : ""}`]);
  }
  if (cop?.nonDisegnati?.totale) note.push([esc(testoNonDisegnati(cop.nonDisegnati, cop.anno, locale)), " data-ds-not-drawn"]);
  if (mappa?.equilibrate) note.push([D.classi]);
  if (raw.type === "map" && raw.level !== "nuts3" && raw.data.some((r) => /Bolzano|Trento/i.test(r.region))) note.push([D.trentino]);
  const noteHtml = note.map(([t, attr = ""]) => [`<span${attr}>${t}</span>`, `<p${attr}>${t}</p>`]);

  const avviso = avvisoAnno(block, scelto, locale);
  const annoNote = segue ? `<p class="dcl-ds-yearnote" data-ds-year-note${avviso ? "" : " hidden"}>${esc(avviso)}</p>` : "";
  const parziale = mappa && mappa.coperte < mappa.totale
    ? `<div class="dcl-ds-partial" role="note">${icon("triangle-alert")}<div><strong>${T.partial}</strong><p>${D.copertura(num(mappa.coperte, locale), num(mappa.totale, locale), raw.year)}</p></div></div>` : "";

  const schede = (sinistra, grafico) => `<div class="dcl-ds-controls">${sinistra}<div class="dcl-ds-tabs" role="tablist" aria-label="${mappa ? testoMappa(locale).vista : D.vista}" hidden><button type="button" role="tab" id="${id}-tc" aria-controls="${id}-c" aria-selected="false">${grafico}</button><button type="button" role="tab" id="${id}-tt" aria-controls="${id}-t" aria-selected="true">${D.tabella}</button></div></div>`;
  const pannelli = (table, sotto = "") => `<div role="tabpanel" id="${id}-c" aria-labelledby="${id}-tc" hidden><div data-ds-chart></div>${sotto}</div><div role="tabpanel" id="${id}-t" aria-labelledby="${id}-tt" data-ds-table>${table}</div>`;
  const soloTabella = raw.type === "ranking" && raw.view !== "bars";
  let body;
  let alt = "";
  if (raw.type === "kpi") body = `<div data-ds-kpi>${kpiHtml(block, scelto, locale)}</div>`;
  else if (soloTabella) body = `<div data-ds-table>${tabellaBlocco(block, scelto, locale)}</div>`;
  else if (mappa) {
    const o = opzioniMappa(block, { fmt: formatter(locale), id, fonte: card.source || card.source_id || "—" });
    alt = alternativaMappa(mappa, o);
    const geo = geometria(geometrie[raw.level ?? "regioni"]);
    const confini = dicituraConfini(geometrie[raw.level ?? "regioni"], locale).replace(/^[^:]+:\s*/, "") || [geo.fonte, geo.edizione, geo.scala].filter(Boolean).join(", ");
    const metodo = metodoMappa({
      fonte: prov.fonteLink,
      pipeline: [card.links?.pipeline ? `<a class="dcl-inline-link is-underline" href="${esc(card.links.pipeline)}">${esc(card.registry_source)}</a>` : esc(card.registry_source ?? ""), ...(card.marts ?? []).map(esc)].filter(Boolean).join(' <span aria-hidden="true">·</span> '),
      licenza: card.license ? prov.licenza : `<span class="is-pending">${prov.licenza}</span>`,
      periodo: `${raw.year} · ${T.run} ${dataEstesa(card.run?.finished_at, locale) || "—"}`,
      copertura: D.copertura(num(mappa.coperte, locale), num(mappa.totale, locale), raw.year),
      geometria: `${esc(confini)}${geo.soloNonCommerciale || !geo.ridistribuzione ? "" : ` · ${esc(geo.ridistribuzione)}`}`,
      nomePeriodo: T.periodRun,
    }, noteHtml.map(([span]) => span), locale);
    body = `${parziale}${schede(barraMappa(mappa, o), testoMappa(locale).mappa)}${filtroMacroaree(mappa, o)}${pannelli(tabellaBlocco(block, scelto, locale))}${metodo}`;
  } else {
    alt = alternativaBlocco(block, scelto, locale);
    const media = raw.type === "series" && raw.secondary_label === "Media UE" ? `<p class="dcl-mono-11">${esc(block.secondary_label)} · ${D.mediaBreve}</p>` : "";
    body = `${schede("<span></span>", D.grafico)}${pannelli(tabellaBlocco(block, scelto, locale), media)}`;
  }
  const altHtml = alt ? `<div class="dcl-ds-alt"><strong>${T.alternative}:</strong> <span data-ds-alt>${alt}</span></div>` : "";
  const notes = noteHtml.length && !mappa ? `<div class="dcl-ds-notes">${noteHtml.map(([, p]) => p).join("")}</div>` : "";
  const run = dataEstesa(card.run?.finished_at, locale);
  const unita = unitaBlocco(block, locale);
  const foot = `<div class="dcl-ds-frame-foot"><div><span>${T.source}: <strong>${prov.fonte}</strong></span><span aria-hidden="true">·</span><span>${T.license}: <strong${card.license ? "" : ' class="is-pending"'}>${prov.licenza}</strong></span>${run ? `<span aria-hidden="true">·</span><span class="dcl-mono">${T.updated} ${run}</span>` : ""}</div>${unita ? `<span class="dcl-mono">${T.unit}: ${unita}</span>` : ""}</div>`;
  const segno = parziale ? '<polygon points="5,1 9,9 1,9"></polygon>' : '<circle cx="5" cy="5" r="4"></circle>';
  return `<section class="dcl-ds-frame" data-ds-block="${i}"><div class="dcl-ds-frame-head"><div><h2 id="${id}" data-ds-title${L(block._it?.has("title") ? "it" : "")}>${esc(titoloBlocco(block, scelto, locale))}</h2>${sub.map((s) => `<p>${esc(s)}</p>`).join("")}</div><div class="dcl-ds-status">${raw.type === "kpi" ? "" : `<span class="dcl-ds-real"><span aria-hidden="true"></span>${T.real}</span>`}${run ? `<span class="dcl-ds-fresh${parziale ? " is-partial" : ""}"><svg width="8" height="8" viewBox="0 0 10 10" aria-hidden="true">${segno}</svg><span>${T.pipelineRun} ${run}</span></span>` : ""}</div></div><div class="dcl-ds-frame-body">${annoNote}${body}${altHtml}${notes}</div>${foot}</section>`;
}

/** Selettore dell'anno (solo se agisce su almeno due anni) e cornici di tutti i blocchi. */
export function corniciBlocchi(card, { locale = "it", copertura = [], geometrie = {}, prov = provenienza(card, locale) } = {}) {
  const D = DETAIL_TEXT[locale];
  const blocks = card.blocks || [];
  const anni = anniSelezionabili(blocks);
  const scelto = anni.length > 1 ? anni[0] : null;
  const ctx = { card, scelto, locale, copertura, geometrie, prov };
  return [
    scelto != null ? `<div class="dcl-ds-toolbar"><label for="dcl-ds-year">${D.selettore}</label><select id="dcl-ds-year" data-ds-year aria-describedby="dcl-ds-year-help" autocomplete="off" disabled>${anni.map((a) => `<option value="${a}"${a === scelto ? " selected" : ""}>${a}</option>`).join("")}</select><p id="dcl-ds-year-help">${blocks.some((b) => b.type !== "kpi" && segueSelezione(b)) ? D.selettoreNota : D.selettoreNotaKpi}</p><p class="dcl-ds-live" role="status" data-ds-live></p></div>` : "",
    ...blocks.map((b, i) => cornice(b, i, ctx)),
  ];
}
