/**
 * attese.mjs — che cosa deve mostrare la pagina di un dataset, dai dati della
 * scheda (`cards.json`). Funzioni pure, senza browser.
 *
 * I valori si ricalcolano qui e non si importano dai moduli che generano la
 * pagina: confrontare la pagina con il suo stesso codice non direbbe niente. Un
 * numero si legge dal testo solo se l'intera scrittura è valida nella lingua e
 * nel formato, poi si confronta entro l'arrotondamento mostrato.
 */

// Numero intero nelle due lingue: gruppi di tre cifre separati, mai separatori
// ripetuti o dell'altra lingua. In italiano quattro cifre possono stare senza punto.
const INTERO = { it: "(?:0|[1-9]\\d{0,3}|[1-9]\\d{0,2}(?:\\.\\d{3})+)", en: "(?:0|[1-9]\\d{0,2}(?:,\\d{3})*)" };
const DECIMALI = { it: ",\\d", en: "\\.\\d" };
const SEGNO = "[-\u2212]?";

// Scrittura completa di ogni formato, unità e decimali compresi: «17» al posto
// di «17,0%» è un errore. I gruppi sono segno, cifre e scala.
const scritture = (l, I = INTERO[l], D = DECIMALI[l]) => ({
  num: [`(${SEGNO})(${I})()`],
  pct: [`(${SEGNO})(${I}${D})()%`],
  deltaPct: [`([-\u2212+])(${I}${D})()%`],
  mlnEur: [l === "en" ? `€(${SEGNO})(${I})() m` : `(${SEGNO})(${I})() mln €`],
  // Con la scala un decimale, senza scala nessuno.
  euroCompact: l === "en" ? [`€(${SEGNO})(${I}${D})(bn|m)`, `€(${SEGNO})(${I})()`] : [`€ (${SEGNO})(${I}${D}) (Mld|Mln)`, `€ (${SEGNO})(${I})()`],
});
const SCRITTURE = Object.fromEntries(["it", "en"].map((l) => [l, Object.fromEntries(Object.entries(scritture(l)).map(([f, e]) => [f, e.map((x) => new RegExp(`^${x}$`))]))]));
const SCALE = { Mld: 1e9, bn: 1e9, Mln: 1e6, m: 1e6 };
const ASSENTE = { it: /^(nessun dato|—)$/, en: /^(no data|—)$/ };

const converti = (cifre, locale) => Number(locale === "en" ? cifre.replaceAll(",", "") : cifre.replaceAll(".", "").replace(",", "."));

/**
 * Numero mostrato in un testo: valore e tolleranza dell'arrotondamento. `null` se
 * l'intero testo non è una scrittura valida del formato in quella lingua. «mln €»
 * di `mlnEur` non è una scala: il dato è già in milioni.
 */
export function leggiNumero(testo, locale = "it", formato = "num") {
  const t = String(testo ?? "").replace(/\s+/g, " ").trim();
  const m = (SCRITTURE[locale]?.[formato || "num"] ?? []).map((re) => t.match(re)).find(Boolean);
  if (!m) return null;
  const [, segno, cifre, sigla] = m;
  const scala = SCALE[sigla] ?? 1;
  const decimali = new RegExp(`${DECIMALI[locale]}$`).test(cifre) ? 1 : 0;
  return { valore: converti(cifre, locale) * scala * (/[-\u2212]/.test(segno) ? -1 : 1), tolleranza: 0.5 * 10 ** -decimali * scala };
}

/** Il testo mostra questo valore, con la sua unità? Un dato assente va dichiarato e non appare mai come numero. */
export function mostra(testo, atteso, locale = "it", formato = "") {
  if (atteso === null || atteso === undefined) return ASSENTE[locale].test(String(testo ?? "").trim());
  const n = leggiNumero(testo, locale, formato);
  return n !== null && Math.abs(n.valore - atteso) <= n.tolleranza * 1.000001 + Math.abs(atteso) * 1e-12;
}

const PROVINCE_AUTONOME = /bolzano|trento|trentino/i;

/** Valori per regione: le province autonome si sommano in Trentino-Alto Adige. */
export function regioniAttese(data) {
  const out = new Map();
  for (const { region, value } of data) {
    if (value === null || value === undefined) continue;
    const nome = PROVINCE_AUTONOME.test(region) ? "Trentino-Alto Adige" : String(region);
    out.set(nome, (out.get(nome) ?? 0) + value);
  }
  return out;
}

const chiave = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const elenco = (righe, max = 3) => righe.slice(0, max).join("; ") + (righe.length > max ? `; e altre ${righe.length - max}` : "");

/** Anni del selettore: serie degli indicatori e classifiche per anno. */
export function anniAttesi(blocks) {
  const anni = blocks.flatMap((b) =>
    b.type === "kpi" ? b.items.flatMap((i) => (i.series ?? []).map((p) => p.x)) : b.type === "ranking" ? (b.data ?? []).map((r) => r.year) : []);
  return [...new Set(anni)].filter(Number.isInteger).sort((a, b) => b - a);
}

/** Anno più recente disponibile, se quello scelto manca. */
const annoMostrato = (anni, scelto) => (anni.includes(scelto) ? scelto : Math.max(...anni));

const campo = (o, nome, locale) => (locale === "en" && o[`${nome}_en`]) || o[nome] || "";
const intervallo = (valori) => {
  const v = [...new Set(valori)].sort((a, b) => (a < b ? -1 : 1));
  return v.length > 1 ? `${v[0]}–${v.at(-1)}` : String(v[0]);
};
const doppioni = (chiavi) => [...new Set(chiavi.filter((k, i) => chiavi.indexOf(k) !== i))];

/** Anno della classifica o degli indicatori mostrati; `null` se il blocco non ne ha uno. */
export function annoDelBlocco(block, scelto) {
  if (block.type === "kpi") {
    const anni = (block.items[0]?.series ?? []).map((p) => p.x);
    return anni.length ? (scelto === null ? anni.at(-1) : annoMostrato(anni, scelto)) : scelto;
  }
  const anni = [...new Set((block.data ?? []).map((r) => r.year).filter(Number.isInteger))];
  return anni.length ? annoMostrato(anni, scelto ?? block.year) : (block.year ?? null);
}

/** Periodo che il titolo deve dichiarare, dopo « · »; `null` per la classifica senza anno. */
export function periodoAtteso(block, scelto = null) {
  if (block.type === "series") return `${block.data[0].x}–${block.data.at(-1).x}`;
  if (block.type === "composition") return intervallo(block.data.map((r) => r.x));
  const anno = annoDelBlocco(block, scelto);
  return anno === null ? null : String(anno);
}

/**
 * Problemi di un blocco: `visto` è ciò che il browser ha letto dalla pagina
 * (`{ titolo, grafici, tabella: { didascalia, teste, righe }, kpi, note }`).
 * `scelto`: anno del selettore, `null` se la pagina non lo ha.
 */
export function problemiBlocco(block, visto, { locale = "it", scelto = null } = {}) {
  const out = [];
  if (!visto) return ["blocco assente dalla pagina"];
  if (!visto.titolo || /undefined|null|NaN/.test(visto.titolo)) out.push(`titolo non valido: «${visto.titolo}»`);

  const confronta = { kpi: null, series: serie, ranking: classifica, map: block.level === "nuts3" ? nuts3 : regioni, composition: composizione }[block.type];
  if (confronta === undefined) return [...out, `tipo di blocco non previsto dal controllo: ${block.type}`];

  // Il titolo dichiara il periodo dei dati mostrati: esattamente quello, non uno
  // qualunque presente nei dati. La classifica senza anno confronta il primo e
  // l'ultimo anno di ogni area: il titolo lo dice a parole, senza un anno.
  const periodo = periodoAtteso(block, scelto);
  const titolo = String(visto.titolo ?? "");
  const nome = block.type === "kpi" ? "" : campo(block, "title", locale);
  const coda = titolo.slice(titolo.lastIndexOf(" · ") + 3);
  if (periodo !== null && !titolo.endsWith(` · ${periodo}`)) out.push(`titolo senza il periodo dei dati mostrati (${periodo}): «${titolo}»`);
  if (periodo === null && block.type !== "kpi" && /\d{4}/.test(coda)) out.push(`titolo con un anno che la scheda non dichiara: «${titolo}»`);
  if (nome && !titolo.startsWith(`${nome} · `)) out.push(`titolo diverso dalla scheda («${nome}»): «${titolo}»`);

  if (block.type === "kpi") return [...out, ...problemiKpi(block, visto, locale, scelto)];

  const soloTabella = block.type === "ranking" && block.view !== "bars";
  if (!soloTabella && !visto.grafici) out.push("grafico non disegnato");

  const righe = visto.tabella?.righe ?? [];
  if (!righe.length) return [...out, "tabella equivalente assente o vuota"];
  if (visto.tabella.didascalia !== titolo) out.push(`didascalia della tabella diversa dal titolo: «${visto.tabella.didascalia}»`);
  if (righe.some((r) => r.length !== visto.tabella.teste.length)) out.push("righe con un numero di celle diverso dalle intestazioni");
  return [...out, ...confronta(block, visto, locale, scelto)];
}

/** Intestazioni delle colonne descritte dalla scheda: dicono che cosa misurano i valori. `attese`: `[posizione, testo]`. */
const intestazioni = (teste, colonne, attese) => [
  ...(teste.length !== colonne ? [`${teste.length} colonne in tabella, ${colonne} attese`] : []),
  ...attese.filter(([i, testo]) => testo && teste[i] !== testo).map(([i, testo]) => `colonna ${i + 1} «${teste[i] ?? ""}», attesa «${testo}»`),
];

function problemiKpi(block, visto, locale, scelto) {
  const celle = visto.kpi ?? [];
  const attese = block.items.flatMap((item) => {
    const s = item.series ?? [];
    const anni = s.map((p) => p.x);
    const anno = anni.length ? (scelto === null ? anni.at(-1) : annoMostrato(anni, scelto)) : null;
    const valore = anno === null ? item.value : s.find((p) => p.x === anno).y;
    const nome = locale === "en" ? item.label_en || item.label : item.label;
    // Una serie che si ferma prima dell'anno scelto lo dichiara nell'etichetta.
    const cella = [{ nome: scelto !== null && anno !== null && anno !== scelto ? `${nome} · ${anno}` : nome, valore, formato: item.format }];
    const base = s[0]?.y;
    if (item.delta && s.length > 1 && s.every((p) => typeof p.y === "number" && p.y > 0)) {
      cella.push({ nome: `Δ ${s[0].x}→${anno}`, valore: ((valore - base) / base) * 100, formato: "deltaPct" });
    }
    return cella;
  });
  if (celle.length !== attese.length) return [`${celle.length} indicatori mostrati, ${attese.length} attesi`];
  const errati = attese.flatMap((a, i) =>
    celle[i][0] === a.nome && mostra(celle[i][1], a.valore, locale, a.formato) ? [] : [`${celle[i].join(" = ")}, atteso ${a.nome} = ${a.valore}`]);
  return errati.length ? [`indicatori diversi dalla scheda: ${elenco(errati)}`] : [];
}

function serie(block, { tabella }, locale) {
  const per = new Map(block.data.map((p) => [String(p.x), p]));
  const presente = (k) => block.data.some((p) => p[k] !== null && p[k] !== undefined);
  const due = Boolean(block.secondary_label) && presente("s");
  const paesi = due && block.secondary_label === "Media UE" && presente("n");
  const colonne = [["y", block.y_format], ...(due ? [["s", block.y_format]] : []), ...(paesi ? [["n", "num"]] : [])];
  // Gli anni senza dati tra il primo e l'ultimo hanno comunque la loro riga.
  const interi = block.data.every((p) => Number.isInteger(p.x));
  const [primo, ultimo] = [Math.min(...block.data.map((p) => p.x)), Math.max(...block.data.map((p) => p.x))];
  const attesi = interi ? Array.from({ length: ultimo - primo + 1 }, (_, i) => String(primo + i)) : [...per.keys()];
  const viste = tabella.righe.map((r) => r[0]);
  const mancanti = attesi.filter((x) => !viste.includes(x));
  const errati = tabella.righe.filter(([x, ...celle]) => colonne.some(([k, formato], i) => !mostra(celle[i], per.get(x)?.[k], locale, formato)));
  return [
    ...intestazioni(tabella.teste, 1 + colonne.length, [[0, campo(block, "x_label", locale)], [1, campo(block, "y_label", locale)], ...(due ? [[2, campo(block, "secondary_label", locale)]] : [])]),
    ...(mancanti.length ? [`periodi assenti dalla tabella: ${elenco(mancanti)}`] : []),
    ...(!mancanti.length && viste.join() !== attesi.join() ? ["periodi ripetuti, estranei o fuori ordine nella tabella"] : []),
    ...(errati.length ? [`valori della serie diversi dalla scheda: ${elenco(errati.map((r) => r.join(" | ")))}`] : []),
  ];
}

/** Colonne: posizione, voce, valore, anno (se c'è), periodo del confronto (se ogni riga lo ha). */
function classifica(block, { tabella }, locale, scelto) {
  const anno = annoDelBlocco(block, scelto);
  const perAnno = block.data.some((r) => Number.isInteger(r.year));
  const attese = perAnno ? block.data.filter((r) => r.year === anno) : block.data;
  const periodi = attese.length > 0 && attese.every((r) => Number.isInteger(r.first_year) && Number.isInteger(r.last_year));
  const out = intestazioni(tabella.teste, 3 + (anno !== null) + periodi, [[1, campo(block, "dimension_label", locale)], [2, campo(block, "measure_label", locale)]]);
  if (tabella.righe.length !== attese.length) return [...out, `${tabella.righe.length} righe in classifica, ${attese.length} attese${anno ? ` per il ${anno}` : ""}`];
  const posizioni = tabella.righe.filter((r, i) => r[0] !== String(i + 1));
  const anni = anno === null ? [] : tabella.righe.filter((r) => r[3] !== String(anno));
  const confronti = periodi ? tabella.righe.filter((r, i) => r.at(-1) !== `${attese[i].first_year}–${attese[i].last_year}`) : [];
  const errati = tabella.righe.filter((r, i) => r[1] !== String(attese[i].label) || !mostra(r[2], attese[i].value, locale, block.measure_format));
  const righe = (r) => elenco(r.map((x) => x.join(" | ")));
  return [
    ...out,
    ...(posizioni.length ? [`posizioni errate in classifica: ${righe(posizioni)}`] : []),
    ...(anni.length ? [`anno errato in classifica, atteso ${anno}: ${righe(anni)}`] : []),
    ...(confronti.length ? [`periodo del confronto diverso dalla scheda: ${righe(confronti)}`] : []),
    ...(errati.length ? [`classifica diversa dalla scheda${anno ? ` per il ${anno}` : ""}: ${righe(errati)}`] : []),
  ];
}

function regioni(block, { tabella }, locale) {
  const attese = new Map([...regioniAttese(block.data)].map(([k, v]) => [chiave(k), v]));
  const viste = tabella.righe.map((r) => chiave(r[0]));
  const errati = tabella.righe.filter((r) => !mostra(r[1], attese.get(chiave(r[0])), locale, block.measure_format));
  const mancanti = [...attese.keys()].filter((k) => !viste.includes(k));
  const ripetute = doppioni(viste);
  return [
    ...intestazioni(tabella.teste, 2, [[0, campo(block, "dimension_label", locale)], [1, campo(block, "measure_label", locale)]]),
    ...(mancanti.length ? [`regioni assenti dalla tabella: ${elenco(mancanti)}`] : []),
    ...(ripetute.length ? [`regioni ripetute nella tabella: ${elenco(ripetute)}`] : []),
    ...(errati.length ? [`valori regionali diversi dalla scheda: ${elenco(errati.map((r) => r.join(" | ")))}`] : []),
  ];
}

/** Numero con cui comincia la nota sui valori senza area: 0 senza nota, `NaN` se non si legge. */
function nonDisegnatiDichiarati(nota, locale) {
  return nota ? (leggiNumero(nota.split(" ")[0], locale)?.valore ?? NaN) : 0;
}

function nuts3(block, { tabella, note }, locale) {
  const attese = new Map(block.data.filter((r) => typeof r.value === "number").map((r) => [String(r.region), r.value]));
  const errati = tabella.righe.filter((r) => !mostra(r[3], attese.get(r[0]), locale, block.measure_format));
  const viste = new Set(tabella.righe.map((r) => r[0]));
  const ripetute = doppioni(tabella.righe.map((r) => r[0]));
  const fuori = [...attese.keys()].filter((k) => !viste.has(k)).length;
  const dichiarati = nonDisegnatiDichiarati(note?.nonDisegnati, locale);
  return [
    ...intestazioni(tabella.teste, 4, [[3, campo(block, "measure_label", locale)]]),
    ...(ripetute.length ? [`aree ripetute nella tabella: ${elenco(ripetute)}`] : []),
    ...(errati.length ? [`valori NUTS 3 diversi dalla scheda: ${elenco(errati.map((r) => r.join(" | ")))}`] : []),
    ...(fuori !== dichiarati ? [`${fuori} valori senza area sulla mappa, la nota ne dichiara ${dichiarati}`] : []),
  ];
}

/**
 * Composizione: una riga per periodo e voce. Colonne: periodo, voce, quota sul
 * totale del periodo (solo con `normalize`), valore. La quota si ricalcola qui;
 * manca se il totale non è positivo o se nel periodo c'è un valore negativo.
 */
function composizione(block, { tabella }, locale) {
  const k = (x, g) => JSON.stringify([String(x), String(g)]);
  const totali = new Map();
  for (const { x, y } of block.data) if (typeof y === "number") totali.set(x, y < 0 ? NaN : (totali.get(x) ?? 0) + y);
  const attese = new Map(block.data.map(({ x, group, y }) => [k(x, group), { y, quota: typeof y === "number" && totali.get(x) > 0 ? (y / totali.get(x)) * 100 : null }]));
  const out = intestazioni(tabella.teste, block.normalize ? 4 : 3, [[0, campo(block, "x_label", locale)], [2, campo(block, "y_label", locale)]]);
  const viste = tabella.righe.map((r) => k(r[0], r[1]));
  const nomi = (chiavi) => elenco(chiavi.map((c) => JSON.parse(c).join(" ")));
  const mancanti = [...attese.keys()].filter((c) => !viste.includes(c));
  const estranee = viste.filter((c) => !attese.has(c));
  const ripetute = doppioni(viste);
  const errati = tabella.righe.filter((r) => {
    const a = attese.get(k(r[0], r[1]));
    return a && (!mostra(r.at(-1), a.y, locale, block.y_format) || (block.normalize && !mostra(r[2], a.quota, locale, "pct")));
  });
  return [
    ...out,
    ...(mancanti.length ? [`periodi o voci assenti dalla tabella: ${nomi(mancanti)}`] : []),
    ...(estranee.length ? [`periodi o voci estranei alla scheda: ${nomi(estranee)}`] : []),
    ...(ripetute.length ? [`periodi o voci ripetuti nella tabella: ${nomi(ripetute)}`] : []),
    ...(errati.length ? [`valori della composizione diversi dalla scheda: ${elenco(errati.map((r) => r.join(" | ")))}`] : []),
  ];
}

/** Righe di una classifica per l'anno mostrato. */
function righeClassifica(block, scelto) {
  const data = block.data ?? [];
  return data.some((r) => Number.isInteger(r.year)) ? data.filter((r) => r.year === annoDelBlocco(block, scelto)) : data;
}

/** Celle che il corpo della tabella di un blocco deve avere almeno: righe per colonne. */
export function celleAttese(block, scelto = null) {
  const n = block.data?.length ?? 0;
  if (block.type === "ranking") return righeClassifica(block, scelto).length * (3 + (annoDelBlocco(block, scelto) !== null));
  if (block.type === "composition") return n * (block.normalize ? 4 : 3);
  if (block.type === "map") return block.level === "nuts3" ? Math.min(n, 1) * 4 : regioniAttese(block.data ?? []).size * 2;
  return n * 2;
}

/**
 * Segni che il grafico di un blocco deve mostrare: `null` se il blocco non ha un
 * grafico. `tipo` è il nome del segno, `minimo` quanti ne servono, `linee` le linee
 * della serie. Uno zero non ha una barra visibile e non si conta: con tutti i valori
 * a zero `minimo` è 0 e il grafico resta con i soli assi.
 */
export function graficoAtteso(block, scelto = null) {
  const pieno = (v) => typeof v === "number" && v !== 0;
  const data = block.data ?? [];
  if (block.type === "series") {
    const due = Boolean(block.secondary_label) && data.some((p) => typeof p.s === "number");
    return { tipo: "dot", minimo: data.filter((p) => typeof p.y === "number").length, linee: 1 + due };
  }
  if (block.type === "composition") return { tipo: "bar", minimo: data.filter((p) => pieno(p.y)).length };
  if (block.type === "map" && block.level === "nuts3") return { tipo: "geo", minimo: new Set(data.filter((p) => typeof p.value === "number").map((p) => p.region)).size, menoNota: true };
  if (block.type === "map") return { tipo: "geo", minimo: regioniAttese(data).size };
  if (block.type === "ranking" && block.view === "bars") {
    return { tipo: "bar", minimo: righeClassifica(block, scelto).filter((r) => pieno(r.value)).length };
  }
  return null;
}

/**
 * Problemi di un grafico: `visto` è `{ svg, visibili, nascosti, linee, motivi, nota }`
 * letto dal browser. La tabella equivalente non conta.
 */
export function problemiGrafico(atteso, visto, locale = "it") {
  if (!visto?.svg) return ["grafico non disegnato"];
  const motivi = visto.motivi.length ? `: ${visto.motivi.join("; ")}` : "";
  const disegnabili = atteso.minimo - (atteso.menoNota ? nonDisegnatiDichiarati(visto.nota, locale) : 0);
  // Nessun segno va bene solo se lo dicono i dati, non se lo dice una nota della pagina.
  const minimo = atteso.minimo === 0 ? 0 : Math.max(1, disegnabili);
  const out = [];
  if (visto.coperti.length) out.push(`grafico non visibile: ${visto.coperti.join("; ")}`);
  if (visto.nascosti) out.push(`${visto.nascosti} segni del grafico non visibili${motivi}`);
  if (!(visto.visibili >= minimo)) out.push(`${visto.visibili} segni visibili nel grafico, almeno ${minimo} attesi`);
  if (atteso.linee && visto.linee < atteso.linee) out.push(`${visto.linee} linee visibili nel grafico, ${atteso.linee} attese`);
  return out;
}

/** Fonte e licenza: stessi valori della scheda sotto ogni blocco (`piedi`, uno per blocco), nei metadati e nel collegamento. */
export function problemiFonte(card, visto, locale = "it") {
  const out = [];
  const licenza = card.license || (locale === "en" ? "not declared" : "non dichiarata");
  const contiene = (lista, valore) => lista.length > 0 && lista.every((t) => t.includes(valore));
  if (!card.source) out.push("fonte non dichiarata nella scheda");
  else if (!contiene(visto.fonte, card.source)) out.push(`fonte diversa dalla scheda («${card.source}»)`);
  if (!contiene(visto.licenza, licenza)) out.push(`licenza diversa dalla scheda («${licenza}»)`);
  if (!visto.piedi.length) out.push("nessun piè con fonte e licenza");
  const senza = visto.piedi.flatMap((t, i) => (!t || !t.includes(licenza) || (card.source && !t.includes(card.source)) ? [i + 1] : []));
  if (senza.length) out.push(`fonte o licenza mancante sotto il blocco ${senza.join(", ")}`);
  if (!card.source_url) out.push("collegamento alla fonte non dichiarato nella scheda");
  else if (!visto.link.includes(new URL(card.source_url).href)) out.push("collegamento alla fonte assente dalla pagina");
  if (!visto.avviso) out.push("avviso sulla licenza assente alla prima visita");
  return out;
}

/** Anno con cui si apre una scheda non unificata; `null` se non ha il selettore. */
export function annoSchedaSemplice(blocks) {
  const anni = [...new Set(blocks.flatMap((b) => (b.type === "series" ? b.data.map((p) => p.x) : b.type === "ranking" ? b.data.map((r) => r.year) : [])))].filter(Number.isInteger);
  const classifiche = blocks.filter((b) => b.type === "ranking" && b.year).map((b) => b.year);
  return anni.length > 1 ? Math.max(...(classifiche.length ? classifiche : anni)) : null;
}

/**
 * Scheda non ancora unificata (`/schede/<slug>`), all'anno di apertura: nome,
 * titoli, indicatori, classifiche in tabella, fonte e licenza. Serie, mappe,
 * composizioni e barre lì non hanno una tabella: si controlla solo che ci sia
 * un disegno per ciascuna.
 */
export function problemiSchedaSemplice(card, visto, locale = "it") {
  const out = [];
  const scelto = annoSchedaSemplice(card.blocks);
  if (visto.nome !== campo(card, "name", locale)) out.push(`nome del dataset «${visto.nome}», atteso «${campo(card, "name", locale)}»`);
  const titoli = card.blocks.map((b) => campo(b, "title", locale)).filter(Boolean);
  const assenti = titoli.filter((t) => !visto.titoli.includes(t));
  if (assenti.length) out.push(`titoli assenti: ${elenco(assenti)}`);
  const indicatori = { type: "kpi", items: card.blocks.filter((b) => b.type === "kpi").flatMap((b) => b.items) };
  out.push(...problemiKpi(indicatori, { kpi: visto.kpi }, locale, scelto));
  const tabelle = card.blocks.filter((b) => b.type === "ranking" && b.view !== "bars");
  if (visto.tabelle.length !== tabelle.length) out.push(`${visto.tabelle.length} classifiche in tabella, ${tabelle.length} attese`);
  else {
    for (const [i, b] of tabelle.entries()) {
      // In queste schede l'anno sta nel sottotitolo e la tabella ha tre colonne.
      const perAnno = b.data.some((r) => Number.isInteger(r.year));
      const righe = (perAnno && scelto !== null ? b.data.filter((r) => r.year === scelto) : b.data).map((r) => ({ label: r.label, value: r.value }));
      out.push(...classifica({ ...b, year: null, data: righe }, { tabella: visto.tabelle[i] }, locale, null).map((p) => `classifica «${campo(b, "title", locale)}»: ${p}`));
    }
  }
  const disegni = card.blocks.filter((b) => b.type !== "kpi" && !tabelle.includes(b)).length;
  if (visto.grafici < disegni) out.push(`${visto.grafici} grafici disegnati, almeno ${disegni} attesi`);
  const licenza = card.license || (locale === "en" ? "not declared" : "non dichiarata");
  if (!visto.voci.some((v) => card.source && v.includes(card.source))) out.push("fonte assente o diversa dalla scheda");
  if (!visto.voci.some((v) => v.includes(licenza))) out.push("licenza assente o diversa dalla scheda");
  if (card.source_url && !visto.link.includes(new URL(card.source_url).href)) out.push("collegamento alla fonte assente dalla pagina");
  return out;
}

/** Parità tra le due lingue: stessa struttura e stessi numeri, testi inglesi presenti. */
export function problemiParita(it, en) {
  const out = [];
  const uguali = (nome, a, b) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${nome}: IT ${JSON.stringify(a).slice(0, 160)}, EN ${JSON.stringify(b).slice(0, 160)}`);
  };
  uguali("numero di sezioni", it.sezioni, en.sezioni);
  uguali("campi dei metadati", it.campi, en.campi);
  uguali("anni del selettore", it.anni, en.anni);
  uguali("dataset collegati", it.collegati, en.collegati);
  for (const [i, a] of it.blocchi.entries()) {
    const b = en.blocchi[i];
    if (!b) continue; // già segnalato da «numero di sezioni»
    uguali(`blocco ${i + 1}, righe e colonne`, [a.tabella?.righe.length, a.tabella?.teste.length], [b.tabella?.righe.length, b.tabella?.teste.length]);
    uguali(`blocco ${i + 1}, note`, a.note.numero, b.note.numero);
    uguali(`blocco ${i + 1}, grafici`, a.grafici, b.grafici);
  }
  if (en.italiani.length) out.push(`testi senza versione inglese: ${elenco(en.italiani)}`);
  return out;
}
