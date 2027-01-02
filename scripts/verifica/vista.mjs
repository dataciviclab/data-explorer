/**
 * vista.mjs — che cosa si vede davvero in una pagina: grafici, indicatori, tabelle
 * e testi. Un solo criterio per tutti: ogni contenuto deve disegnare pixel propri.
 * Si spegne da solo, e nel suo riquadro l'immagine deve cambiare. Non conta come sia
 * stato nascosto: gli stili servono a dire il motivo, e a scartare ciò che è quasi
 * trasparente.
 *
 * Si parte dai contenuti obbligatori, ricavati dalla scheda (`vistaAttesa`), e ogni
 * loro testo si controlla da solo, cella per cella. Le eccezioni di `DI_PROPOSITO`
 * valgono solo per il resto: su un contenuto obbligatorio sono un errore.
 */
/* global createImageBitmap, document, getComputedStyle, NodeFilter, OffscreenCanvas, window */
import { annoDelBlocco, annoSchedaSemplice, celleAttese, graficoAtteso, problemiGrafico } from "./attese.mjs";

// Il grafico di un blocco: non la legenda (`-ramp`, `-swatch`) né i segni decorativi.
export const GRAFICO = 'svg:not([aria-hidden="true"]):not([class$="-ramp"]):not([class*="-swatch"] svg)';
// I segni che portano i dati, nei gruppi che Plot nomina: assi, griglia e riferimenti non contano.
const SEGNI = { bar: '[aria-label="bar"] rect', dot: '[aria-label="dot"] circle', geo: '[aria-label="geo"] path', line: '[aria-label="line"] path' };
// Testata e corpo della pagina: menu e piè del sito non sono della scheda.
const RADICI = ".dcl-pagehead, main";
/**
 * Nascosti di proposito: il titolo della tabella delle colonne, per gli screen
 * reader, riquadri chiusi, la copertura della mappa in un altro anno, e il titolo delle schede
 * `/schede/`, che si vede nella testata. I pannelli delle schede «Grafico / Tabella»
 * non selezionate si riconoscono dalla scheda che li comanda. Un `hidden` qualsiasi
 * non basta, e nemmeno `aria-hidden`, che esclude solo i segni senza lettere né cifre,
 * o la classe `dcl-sr-only`: altrove vale solo per dire che un dato non è indicato.
 */
const DI_PROPOSITO = ".dcl-ds-schema caption .dcl-sr-only, details:not([open]) > :not(summary), [data-ds-coverage-year][hidden], main.dcl-framed h1";
// Obbligatori in ogni pagina, quando ci sono: titoli, campi dei metadati, avvisi, note e selettori.
const TESTI = ".dcl-pagehead h1, .dcl-pagehead .dcl-lead, main h2, main h3, main [data-field], main dt, main dd, .dcl-frame-notice, [data-ds-year-note], main label:not([data-ds-table] *), main [role=tab]";

/** Strumenti comuni, messi nella pagina: una funzione passata al browser non ne vede altre. */
function installa(diProposito) {
  const SOGLIA = 0.1; // sotto il 10% di opacità un elemento non si distingue dallo sfondo
  const MINIMO = 4; // altezza in pixel sotto la quale un testo non si legge
  const nome = (e) => (e.id ? `#${e.id}` : `${e.tagName.toLowerCase()}${e.getAttribute("class") ? `.${e.getAttribute("class").split(" ")[0]}` : ""}`);
  const alfa = (c) => {
    if (c === "none" || c === "transparent") return 0;
    const m = /^(?:rgba|hsla)\(|\//.test(c) ? c.match(/[,/]\s*([\d.]+)(%?)\s*\)$/) : null;
    return m ? Number(m[1]) / (m[2] ? 100 : 1) : 1;
  };
  const antenati = new Map();
  /** Motivo per cui gli stili di un elemento o dei suoi antenati lo nascondono; `opacita` cumulata. */
  const stato = (e) => {
    if (!e || e === document) return { motivo: "", opacita: 1 };
    if (antenati.has(e)) return antenati.get(e);
    const su = stato(e.parentElement);
    const s = getComputedStyle(e);
    const opacita = su.opacita * Number(s.opacity);
    const motivo = su.motivo || (s.display === "none" ? `display: none (${nome(e)})` : opacita < SOGLIA ? `opacity ${Math.round(opacita * 100) / 100} (${nome(e)})` : "");
    const out = { motivo, opacita };
    antenati.set(e, out);
    return out;
  };
  const nascosto = (e) => {
    const s = getComputedStyle(e);
    return stato(e).motivo || (s.visibility === "visible" ? "" : `visibility: ${s.visibility}`);
  };
  const senzaColore = (e, testo = false) => {
    const s = getComputedStyle(e);
    const o = stato(e).opacita;
    const svg = e.namespaceURI.endsWith("svg");
    if (testo && !svg) return alfa(s.webkitTextFillColor) * o >= SOGLIA ? "" : "senza colore";
    const pieno = alfa(s.fill) * Number(s.fillOpacity) * o >= SOGLIA && e.tagName !== "line";
    const contorno = alfa(s.stroke) * Number(s.strokeOpacity) * o >= SOGLIA && parseFloat(s.strokeWidth) > 0;
    return pieno || contorno ? "" : "senza colore";
  };
  const dimensioni = (b) => `dimensioni ${Math.round(b.width)}×${Math.round(b.height)}`;

  /** Nascosto di proposito: nell'elenco, o pannello di una scheda non selezionata. */
  const spenti = () => new Set([...document.querySelectorAll('[role="tablist"]')].flatMap((l) => {
    const tab = [...l.querySelectorAll('[role="tab"]')];
    return tab.some((t) => t.getAttribute("aria-selected") === "true") ? tab.filter((t) => t.getAttribute("aria-selected") !== "true").map((t) => document.getElementById(t.getAttribute("aria-controls"))) : [];
  }).filter((p) => p?.hidden));
  /** Che cosa dichiara nascosto un testo; `decorativo` se è un segno senza lettere né cifre. */
  const marcato = (e, testo, pannelli) => {
    const a = e.closest('[aria-hidden="true"]');
    if (a && !/[\p{L}\p{N}]/u.test(testo)) return { decorativo: true };
    const c = e.closest(diProposito) ?? (/^\s*(non indicato|not specified)\s*$/.test(testo) ? e.closest(".dcl-sr-only") : null);
    if (c) return { da: c, esente: true };
    for (let x = e; x; x = x.parentElement) if (pannelli.has(x)) return { da: x, esente: true };
    const da = a ?? e.closest(".dcl-sr-only");
    return da ? { da } : {};
  };

  // `voci`: ciò che deve disegnare pixel propri; `problemi`: gli elementi segnalati.
  window.dclVista = { nome, nascosto, senzaColore, dimensioni, spenti, marcato, MINIMO, voci: [], problemi: [], aperti: [] };
}

/** Segni visibili di un grafico del contenitore: quale, se ne ha più di uno, lo dice `indice`. */
function guardaGrafico(radice, { grafico, segni, indice = 0, nota, chiave }) {
  const { nascosto, senzaColore, dimensioni, voci, MINIMO } = window.dclVista;
  const svg = radice.querySelectorAll(grafico)[indice];
  const out = { svg: Boolean(svg), visibili: 0, nascosti: 0, linee: 0, motivi: [], coperti: [], nota };
  if (!svg) return out;
  const box = svg.getBoundingClientRect();
  const perche = nascosto(svg) || (box.width < 1 || box.height < 1 ? dimensioni(box) : "");
  if (perche) return { ...out, coperti: [perche] };
  const motivi = new Set();
  const conta = (sel) => {
    const linea = sel === segni.linee;
    const disegnati = [];
    let n = 0;
    for (const e of svg.querySelectorAll(sel)) {
      const m = nascosto(e) || senzaColore(e);
      const b = e.getBoundingClientRect();
      const disegnato = linea ? b.width > 0 || b.height > 0 : b.width > 0 && b.height > 0;
      if (m) {
        out.nascosti += 1;
        motivi.add(m);
      } else if (disegnato) {
        n += 1;
        disegnati.push({ lato: linea ? Infinity : Math.min(b.width, b.height), voce: { tipo: linea ? "linea" : "segno", chiave, e, misura: () => [e.getBoundingClientRect()] } });
      } // la barra di uno zero non ha larghezza: non si vede, ma non è nascosta
    }
    // Un segno di pochi pixel può stare tutto sotto il bordo di quelli vicini: si provano gli altri, e almeno il più grande.
    const grande = Math.max(...disegnati.map((x) => x.lato));
    voci.push(...disegnati.filter(({ lato }) => lato >= Math.min(MINIMO, grande)).map(({ voce }) => voce));
    return n;
  };
  out.visibili = conta(segni.dati);
  if (segni.linee) out.linee = conta(segni.linee);
  out.motivi = [...motivi].slice(0, 3);
  return out;
}

/** Mette tra le voci da controllare tutti i testi delle radici. */
function raccogliTesti({ radici, obbligatori }) {
  const { nome, nascosto, senzaColore, dimensioni, spenti, marcato, MINIMO, voci, problemi } = window.dclVista;
  const pannelli = spenti();
  const visti = new Set();
  const obbligati = new Map();
  for (const { nome: cosa, sel } of obbligatori) for (const e of document.querySelectorAll(sel)) if (!obbligati.has(e)) obbligati.set(e, cosa);
  const obbligo = (e) => {
    for (let x = e; x; x = x.parentElement) if (obbligati.has(x)) return x;
    return null;
  };
  // Che cosa resta di un contenuto per chi ascolta: un segno decorativo accanto a un testo sì, da solo no.
  const ascoltato = (e) => {
    const c = e.cloneNode(true);
    for (const x of c.querySelectorAll('[aria-hidden="true"]')) x.remove();
    return !e.closest('[aria-hidden="true"]') && Boolean(c.textContent.trim());
  };
  // `nodi`: per ogni pezzo di testo, i suoi rettangoli, uno per riga, e se ha lettere o cifre.
  const guarda = (e, testo, nodi, largo = true) => {
    const su = obbligo(e);
    const m = marcato(e, testo, pannelli);
    if (m.esente && !su) return;
    const decorativo = m.decorativo && (!su || ascoltato(su));
    if (su && !decorativo && (m.da || m.decorativo)) problemi.push({ e, cosa: `${obbligati.get(su)}: contenuto obbligatorio marcato come nascosto`, motivo: nome(m.da ?? e.closest('[aria-hidden="true"]')), testo });
    const misura = () => nodi.flatMap(({ rettangoli, lettere }) => {
      const q = rettangoli().filter((x) => x.width > 0 && x.height > 0);
      return q.map(({ left, top, right, bottom, width, height }) => ({ left, top, right, bottom, width, height, largo, lettere: lettere && (q.length === 1 || width >= 12) }));
    });
    const q = misura();
    const alto = Math.max(0, ...q.map((x) => x.height));
    const motivo = nascosto(e) || senzaColore(e, true) || (alto < MINIMO ? dimensioni(q[0] ?? { width: 0, height: 0 }) : "");
    voci.push({ tipo: "testo", e, testo, misura, motivo, decorativo });
  };
  for (const base of document.querySelectorAll(radici)) {
    const giro = document.createTreeWalker(base, NodeFilter.SHOW_TEXT);
    for (let n = giro.nextNode(); n; n = giro.nextNode()) {
      const e = n.parentElement;
      if (!n.data.trim() || visti.has(e) || e.closest("script, style, template, noscript, select, svg title, svg desc")) continue;
      visti.add(e);
      const nodi = [...e.childNodes].filter((x) => x.nodeType === 3 && x.data.trim());
      guarda(e, nodi.map((x) => x.data).join(" "), nodi.map((x) => {
        const i = document.createRange();
        i.selectNodeContents(x);
        return { rettangoli: () => [...i.getClientRects()], lettere: /[\p{L}\p{N}]/u.test(x.data) };
      }));
    }
    for (const e of base.querySelectorAll("select")) guarda(e, e.selectedOptions[0]?.textContent ?? "", [{ rettangoli: () => [e.getBoundingClientRect()], lettere: true }], false);
  }
}

/**
 * Prossimo giro di prova: quali voci spegnere insieme, e la parte di pagina da
 * fotografare. Nello stesso gruppo stanno solo voci che non si toccano: così un
 * pixel che cambia in un riquadro è della voce di quel riquadro, non di una vicina.
 * Ciò che sta in un riquadro che scorre si prova quando è in vista; con `scorri` si
 * scorre fino alla prima riga non ancora provata. `null`: non resta nulla.
 */
function prossimoGiro(scorri) {
  const { voci } = window.dclVista;
  const attive = voci.filter((v) => !v.motivo && !v.cieca);
  const scorre = (c, s, asse) => /auto|scroll/.test(s[`overflow${asse}`]) && (asse === "X" ? c.scrollWidth > c.clientWidth : c.scrollHeight > c.clientHeight);
  /** I riquadri che scorrono attorno a una voce, con gli assi su cui lo fanno. */
  const riquadri = (v) => {
    if (!v.riquadri) {
      v.riquadri = [];
      for (let x = v.e.parentElement; x && x !== document.body && x !== document.documentElement; x = x.parentElement) {
        const s = getComputedStyle(x);
        const assi = { c: x, x: scorre(x, s, "X"), y: scorre(x, s, "Y") };
        if (Math.min(x.clientWidth, x.clientHeight) >= 20 && (assi.x || assi.y)) v.riquadri.push(assi);
      }
    }
    return v.riquadri;
  };
  const vista = (c) => {
    const b = c.getBoundingClientRect();
    return { left: b.left + c.clientLeft, top: b.top + c.clientTop, right: b.left + c.clientLeft + c.clientWidth, bottom: b.top + c.clientTop + c.clientHeight };
  };
  const dentro = (r, v) => riquadri(v).every(({ c, x, y }) => {
    const q = vista(c);
    return (!x || (r.left >= q.left - 1 && r.right <= q.right + 1)) && (!y || (r.top >= q.top - 1 && r.bottom <= q.bottom + 1));
  });
  const forzate = new Map();
  if (scorri) {
    const mossi = new Set();
    for (const v of attive) {
      const i = v.righe.indexOf(undefined);
      if (i < 0 || riquadri(v).some(({ c }) => mossi.has(c))) continue;
      for (const { c, x: inX, y: inY } of riquadri(v)) {
        mossi.add(c);
        const [r, q] = [v.misura()[i], vista(c)];
        const sposta = (a, b, x, y) => (b - a > y - x ? a - x : (a + b - x - y) / 2); // al centro; se è più grande, dal suo inizio
        c.scrollBy({ left: inX ? sposta(r.left, r.right, q.left, q.right) : 0, top: inY ? sposta(r.top, r.bottom, q.top, q.bottom) : 0, behavior: "instant" });
      }
      forzate.set(v, i);
    }
  }
  const gruppi = [];
  const tocca = (a, b) => a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom + 2 && b.top < a.bottom + 2;
  const d = document.documentElement;
  const pronte = attive.map((v) => {
    const righe = v.misura();
    v.righe ??= righe.map(() => undefined);
    return { v, righe, ora: righe.flatMap((r, i) => (v.righe[i] === undefined && (dentro(r, v) || forzate.get(v) === i) ? [i] : [])) };
  }).filter(({ ora }) => ora.length);
  // Una pagina più alta della finestra si prova a fasce: la prima riga non provata va sotto la testata del sito, che resta ferma.
  const alta = d.scrollHeight > window.innerHeight;
  const prima = Math.min(...pronte.flatMap(({ righe, ora }) => ora.map((i) => righe[i].top)));
  if (alta && pronte.length) {
    const y = window.scrollY;
    window.scrollTo({ left: 0, top: y + prima - 600, behavior: "instant" });
    for (const p of pronte) {
      const nuove = p.v.misura();
      p.ora = p.ora.filter((i) => p.righe[i].top === prima || (p.righe[i].top >= prima && nuove[i].bottom <= window.innerHeight));
      p.righe = nuove;
    }
  }
  for (const { v, righe, ora } of pronte) {
    if (!ora.length) continue;
    v.ora = ora;
    v.box = righe.map((r) => ({ ...r, x0: Math.max(0, r.left), y0: Math.max(0, r.top), x1: Math.min(d.clientWidth, r.right), y1: Math.min(window.innerHeight, r.bottom) }));
    const g = gruppi.find((x) => x.every(({ righe: q }) => !q.some((a) => righe.some((b) => tocca(a, b)))));
    if (g) g.push({ v, righe });
    else gruppi.push([{ v, righe }]);
  }
  /** La parte di pagina che contiene i riquadri da confrontare. */
  const ritaglio = (voci) => {
    const b = voci.flatMap((v) => v.ora.map((i) => v.box[i])).filter((q) => q.x1 > q.x0 && q.y1 > q.y0);
    if (!b.length) return { x: 0, y: 0, width: 1, height: 1 };
    const x = Math.floor(Math.min(...b.map((q) => q.x0)));
    const y = Math.floor(Math.min(...b.map((q) => q.y0)));
    return { x, y, width: Math.ceil(Math.max(...b.map((q) => q.x1))) - x, height: Math.ceil(Math.max(...b.map((q) => q.y1))) - y };
  };
  window.dclVista.gruppi = gruppi.map((g) => g.map(({ v }) => v));
  return gruppi.length ? { tutto: ritaglio(window.dclVista.gruppi.flat()), gruppi: window.dclVista.gruppi.map(ritaglio) } : null;
}

/** Spegne le voci di un gruppo, senza spostare nulla e senza toccare gli elementi che contengono. */
function spegni(indice) {
  const prima = new Map();
  const metti = (e, proprieta) => {
    if (!prima.has(e)) prima.set(e, e.getAttribute("style"));
    for (const [k, v] of Object.entries(proprieta)) e.style.setProperty(k, v, "important");
  };
  const colori = (e) => {
    const s = getComputedStyle(e);
    return e.namespaceURI.endsWith("svg") ? { fill: s.fill, stroke: s.stroke } : { "-webkit-text-fill-color": s.webkitTextFillColor };
  };
  const testi = window.dclVista.gruppi[indice].filter((v) => v.tipo === "testo").map((v) => v.e);
  const figli = new Map(testi.flatMap((e) => [...e.querySelectorAll("*")]).map((x) => [x, colori(x)]));
  for (const [x, c] of figli) metti(x, c);
  for (const e of testi) metti(e, Object.fromEntries(Object.keys(colori(e)).map((k) => [k, "transparent"])));
  for (const v of window.dclVista.gruppi[indice]) if (v.tipo !== "testo") metti(v.e, { visibility: "hidden" });
  window.dclVista.prima = prima;
}

/**
 * Apre in altezza i riquadri che scorrono, perché ogni riga sia in vista senza
 * scorrere. Uno troppo piccolo per essere usato resta com'è: il suo contenuto è nascosto.
 */
function apri() {
  for (const v of window.dclVista.voci) v.riquadri = null; // aperti, non scorrono più in altezza
  for (const e of [...document.querySelectorAll("main *")].reverse()) { // da dentro a fuori: chi contiene cresce con il contenuto
    if (e.scrollHeight <= e.clientHeight || Math.min(e.clientWidth, e.clientHeight) < 20 || !/auto|scroll/.test(getComputedStyle(e).overflowY)) continue;
    window.dclVista.aperti.push([e, e.getAttribute("style")]);
    for (const [k, v] of Object.entries({ "box-sizing": "border-box", "max-height": "none", height: `${e.scrollHeight + e.offsetHeight - e.clientHeight}px` })) e.style.setProperty(k, v, "important");
  }
}

/** Rimette gli stili di prima: di un gruppo spento, o dei riquadri aperti. */
function riaccendi(quali = "prima") {
  for (const [e, s] of window.dclVista?.[quali] ?? []) {
    e.setAttribute("style", s ?? ""); // togliere subito l'attributo lo lascerebbe vuoto
    if (s === null) e.removeAttribute("style");
  }
}

/** Confronta le due immagini nel riquadro di ogni riga del gruppo. */
async function confronta({ indice, con, senza, tutto, parte }) {
  // Differenza minima di un canale, su 255. L'area più chiara di una mappa è legittima: basta che si distingua.
  const SCARTO = { testo: 16, segno: 4, linea: 4 };
  const { gruppi, MINIMO } = window.dclVista;
  const pixel = async (b64) => {
    const bmp = await createImageBitmap(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "image/png" }));
    const c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d");
    c.drawImage(bmp, 0, 0);
    return c.getImageData(0, 0, bmp.width, bmp.height);
  };
  if (con) window.dclVista.con = await pixel(con);
  const a = window.dclVista.con;
  const b = await pixel(senza);
  const k = a.width / tutto.width;
  /** Larghezza e altezza, in pixel della pagina, di ciò che cambia nel riquadro. */
  const traccia = ({ x0, y0, x1, y1 }, scarto) => {
    const q = { x0: Infinity, y0: Infinity, x1: -1, y1: -1 };
    const [dx, dy] = [(parte.x - tutto.x) * k, (parte.y - tutto.y) * k];
    for (let y = Math.max(0, Math.floor((y0 - parte.y) * k)); y < Math.min(b.height, Math.ceil((y1 - parte.y) * k)); y += 1) {
      for (let x = Math.max(0, Math.floor((x0 - parte.x) * k)); x < Math.min(b.width, Math.ceil((x1 - parte.x) * k)); x += 1) {
        const i = (y * b.width + x) * 4;
        const j = ((y + dy) * a.width + x + dx) * 4;
        if (![0, 1, 2].some((c) => Math.abs(a.data[j + c] - b.data[i + c]) >= scarto)) continue;
        Object.assign(q, { x0: Math.min(q.x0, x), y0: Math.min(q.y0, y), x1: Math.max(q.x1, x), y1: Math.max(q.y1, y) });
      }
    }
    return q.x1 < 0 ? { w: 0, h: 0 } : { w: (q.x1 - q.x0 + 1) / k, h: (q.y1 - q.y0 + 1) / k };
  };
  for (const v of gruppi[indice]) {
    for (const i of v.ora) {
      const { w, h } = traccia(v.box[i], SCARTO[v.tipo]);
      const { lettere, largo, width } = v.box[i];
      v.righe[i] = w > 0 && (!lettere || (h >= MINIMO && w >= (largo ? width / 2 : MINIMO)));
      if (!v.righe[i]) v.cieca = true;
    }
  }
  // Un grafico ridisegnato ha elementi nuovi, che non sono stati spenti.
  return gruppi.flat().every((v) => v.e.isConnected);
}

/** Che cosa non si vede: segni per grafico, testi, e contenuti obbligatori che mancano. */
function concludi({ radici, obbligatori, immagine }) {
  const { voci, problemi, spenti, marcato } = window.dclVista;
  const buoni = new Set(voci.filter((v) => v.tipo === "testo" && !v.motivo && !v.cieca).map((v) => v.e));
  const siVede = (e) => buoni.has(e) || [...e.querySelectorAll("*")].some((x) => buoni.has(x));
  for (const v of voci) if (v.tipo === "testo" && !v.decorativo && !buoni.has(v.e)) problemi.push({ e: v.e, testo: v.testo, motivo: v.motivo || immagine });
  // Due punti o due linee con gli stessi valori coincidono: quello sotto non ha pixel propri.
  const coincide = (v) => voci.some((w) => {
    if (w === v || w.tipo !== v.tipo || w.cieca || !/^(circle|path)$/.test(v.e.tagName) || (v.tipo === "segno" && v.e.tagName !== "circle")) return false;
    const [a, b] = [v.e.getBoundingClientRect(), w.e.getBoundingClientRect()];
    return ["left", "top", "right", "bottom"].every((k) => Math.abs(a[k] - b[k]) <= 2);
  });
  const segni = {};
  for (const v of voci) if (v.tipo !== "testo" && v.cieca && !coincide(v)) segni[v.chiave] = (segni[v.chiave] ?? 0) + 1;
  // Una cella può sembrare vuota solo se a chi ascolta dice che il dato non è indicato.
  const pannelli = spenti();
  const richiesti = obbligatori.map(({ sel }) => sel).join(", ");
  for (const e of document.querySelectorAll(radici.split(", ").map((x) => `${x} :is(th, td)`).join(", "))) {
    if (!e.textContent.trim() || /^(non indicato|not specified)$/.test(e.textContent.trim()) || marcato(e, "a", pannelli).esente || (richiesti && e.closest(richiesti))) continue;
    if (!siVede(e)) problemi.push({ e, cosa: "cella senza testo visibile", motivo: "", testo: e.textContent });
  }
  const corto = (x) => x.replace(/\s+/g, " ").trim().slice(0, 40);
  const mancanti = [];
  for (const { nome: cosa, sel, minimo } of obbligatori) {
    const tutti = [...document.querySelectorAll(sel)];
    if (tutti.length < minimo) mancanti.push(`${cosa}: ${tutti.length} in pagina, ${minimo} attesi`);
    // Un avviso senza testo, in attesa di servire, non manca: lo è solo se la scheda lo prevede.
    const vuoti = tutti.filter((e) => !e.textContent.trim());
    if (minimo && vuoti.length) mancanti.push(`${cosa}: contenuto obbligatorio vuoto, ${vuoti.length} su ${tutti.length}`);
    const ciechi = tutti.filter((e) => e.textContent.trim() && !siVede(e));
    if (ciechi.length) mancanti.push(`${cosa}: contenuto obbligatorio non visibile, ${ciechi.length} su ${tutti.length}: ${ciechi.slice(0, 3).map((e) => `«${corto(e.textContent)}»`).join(", ")}`);
  }
  const dove = (e) => {
    const b = e.closest("[data-ds-block]");
    return b ? `blocco ${Number(b.dataset.dsBlock) + 1}: ` : "";
  };
  return { segni, mancanti, problemi: problemi.map(({ e, cosa, testo, motivo }) => ({ dove: cosa?.includes("obbligatorio") ? "" : dove(e), cosa, testo: corto(testo), motivo })) };
}

// Oltre una certa altezza il browser fotografa male: le pagine più alte si provano a fasce.
const ALTEZZA = 8000;
const IMMAGINE = "non si vede nell'immagine: coperto, tagliato, fuori dalla pagina o dello stesso colore dello sfondo";

/** Testi con lo stesso motivo in una riga sola. */
function raccolti(problemi) {
  const per = new Map();
  for (const { dove, cosa = "testo non visibile", testo, motivo } of problemi) {
    const k = `${dove}${cosa}${motivo ? `, ${motivo}` : ""}`;
    per.set(k, [...(per.get(k) ?? []), `«${testo}»`]);
  }
  return [...per].map(([k, t]) => `${k}: ${t.slice(0, 3).join(", ")}${t.length > 3 ? ` e altri ${t.length - 3}` : ""}`);
}

/** Un giro di controlli; `null` se intanto la pagina ha ridisegnato qualcosa. */
async function giroDiControlli(page, { grafici, obbligatori }, lingua) {
  await page.evaluate(installa, DI_PROPOSITO);
  const out = [];
  for (const { nome, radice, indice, atteso, nota } of grafici) {
    const segni = { dati: SEGNI[atteso.tipo], linee: atteso.linee ? SEGNI.line : null };
    const contenitore = page.locator(radice).first();
    const testoNota = nota && (await page.locator(nota).count()) ? (await page.locator(nota).first().textContent()).trim() : "";
    const visto = (await contenitore.count()) ? await contenitore.evaluate(guardaGrafico, { grafico: GRAFICO, segni, indice, nota: testoNota, chiave: nome }) : null;
    out.push(...problemiGrafico(atteso, visto, lingua).map((p) => `${nome}: ${p}`));
  }
  await page.evaluate(raccogliTesti, { radici: RADICI, obbligatori });
  // Prima la pagina com'è; poi, per ciò che non è in vista, si aprono e si scorrono i riquadri.
  const scatta = async (clip) => (await page.screenshot({ animations: "disabled", clip })).toString("base64");
  for (const scorri of [false, true]) {
    if (scorri) await page.evaluate(apri);
    for (let giro; (giro = await page.evaluate(prossimoGiro, scorri));) {
      const con = await scatta(giro.tutto);
      for (const [indice, parte] of giro.gruppi.entries()) {
        await page.evaluate(spegni, indice);
        const senza = await scatta(parte);
        await page.evaluate(riaccendi, "prima");
        // La prima immagine resta nella pagina per i gruppi dello stesso giro.
        if (await page.evaluate(confronta, { indice, con: indice ? null : con, senza, tutto: giro.tutto, parte })) continue;
        await page.evaluate(riaccendi, "aperti");
        return null;
      }
    }
  }
  const { segni, mancanti, problemi } = await page.evaluate(concludi, { radici: RADICI, obbligatori, immagine: IMMAGINE });
  for (const { nome } of grafici) if (segni[nome]) out.push(`${nome}: ${segni[nome]} segni del grafico non visibili: ${IMMAGINE}`);
  return [...out, ...mancanti, ...raccolti(problemi)];
}

/**
 * Problemi di visibilità della pagina com'è adesso. `grafici`: `{ nome, radice,
 * indice?, atteso, nota? }`; `obbligatori`: `{ nome, sel, minimo }`. La tabella
 * equivalente non sostituisce un grafico.
 */
export async function problemiVista(page, { grafici = [], obbligatori = [] }, { lingua = "it" } = {}) {
  // Una finestra alta quanto la pagina: una schermata dell'intera pagina la
  // ridimensionerebbe ogni volta, e i grafici si ridisegnerebbero nel mezzo.
  const finestra = page.viewportSize();
  const scorsi = await page.evaluateHandle(() => [document.documentElement, ...document.querySelectorAll("body *")].filter((e, i) => !i || e.scrollTop || e.scrollLeft).map((e) => [e, e.scrollLeft, e.scrollTop]));
  try {
    for (let prova = 0; prova < 6; prova += 1) {
      const alta = await page.evaluate(() => document.documentElement.scrollHeight);
      if (alta > page.viewportSize().height) await page.setViewportSize({ width: finestra.width, height: Math.min(alta, ALTEZZA) });
      if (prova || alta > finestra.height) await page.waitForTimeout(200); // ridisegno dei grafici
      const problemi = await giroDiControlli(page, { grafici, obbligatori }, lingua);
      if (problemi) return problemi;
    }
    throw new Error("la pagina continua a ridisegnarsi: visibilità non controllata");
  } finally {
    if (page.viewportSize().height !== finestra.height) await page.setViewportSize(finestra);
    await page.evaluate(riaccendi, "aperti");
    await page.evaluate((prima) => {
      for (const e of new Set((window.dclVista?.voci ?? []).flatMap((v) => v.riquadri ?? []).map(({ c }) => c))) e.scrollTo({ left: 0, top: 0, behavior: "instant" });
      for (const [e, left, top] of prima) e.scrollTo({ left, top, behavior: "instant" });
    }, scorsi);
    await scorsi.dispose();
  }
}

/**
 * Che cosa deve vedersi in una pagina, dai dati della scheda. `vista`: «iniziale», o
 * «tabella» con le tabelle equivalenti aperte al posto dei grafici.
 */
export function vistaAttesa(card, unificata, { scelto = null, vista = "iniziale" } = {}) {
  const grafici = [];
  const obbligatori = [];
  const serve = (nome, sel, minimo = 1) => obbligatori.push({ nome, sel, minimo });
  const anno = unificata ? scelto : annoSchedaSemplice(card.blocks);
  const indicatori = (b) => (b.type === "kpi" ? b.items.length : 0);
  serve("titolo della pagina", ".dcl-pagehead h1");
  serve("sommario della pagina", ".dcl-pagehead .dcl-lead");
  if (!unificata) {
    for (const [i, b] of card.blocks.entries()) {
      const atteso = graficoAtteso(b, anno);
      if (atteso) grafici.push({ nome: `blocco ${i + 1} (${b.type})`, atteso: { ...atteso, menoNota: false, minimo: atteso.menoNota ? Math.min(1, atteso.minimo) : atteso.minimo }, radice: ".dcl-blocks", indice: grafici.length });
    }
    const kpi = card.blocks.reduce((n, b) => n + indicatori(b), 0);
    const tabelle = card.blocks.filter((b) => b.type === "ranking" && b.view !== "bars" && b.data?.length);
    serve("nome di un indicatore", ".dcl-blocks .card h3", kpi);
    serve("valore di un indicatore", ".dcl-blocks .card .big", kpi);
    serve("titolo di un blocco", ".dcl-blocks h2", card.blocks.filter((b) => b.type !== "kpi" && b.title).length);
    serve("intestazione di una tabella", ".dcl-blocks thead th", tabelle.length * 2);
    serve("cella di una tabella", ".dcl-blocks tbody :is(th, td)", tabelle.length * 2);
    serve("etichette dei grafici", ".dcl-blocks svg text", grafici.length);
    serve("testo della pagina", TESTI, 0);
    return { grafici, obbligatori };
  }
  serve("fonte", '[data-field="card.source"]');
  serve("licenza", '[data-field="card.license"]');
  if (scelto !== null) serve("selettore dell'anno", "[data-ds-year]");
  const areale = card.blocks.find((b) => b.type === "map" && b.level === "nuts3")?.year;
  for (const [i, b] of card.blocks.entries()) {
    const nome = `blocco ${i + 1} (${b.type})`;
    const base = `[data-ds-block="${i}"]`;
    const atteso = graficoAtteso(b, scelto);
    if (atteso && vista === "iniziale") grafici.push({ nome, atteso, radice: `${base} [data-ds-chart]`, nota: `${base} [data-ds-not-drawn]` });
    const anno = annoDelBlocco(b, scelto);
    if (atteso && vista === "iniziale") {
      serve(`${nome}, testi del grafico`, `${base} [data-ds-chart]`);
      // Il titolo sta nello stesso riquadro: assi e legenda si cercano a parte. Una mappa ha solo la legenda.
      serve(`${nome}, etichette del grafico`, `${base} [data-ds-chart] ${b.type === "map" ? ':is(svg:not([aria-hidden="true"]) text, [class*="-swatch"])' : `${GRAFICO} text`}`);
    }
    // La copertura delle aree vale per l'anno della mappa NUTS 3: negli altri anni si nasconde, e solo quella.
    serve(`${nome}, nota`, `${base} .dcl-ds-notes p${areale && areale !== anno ? `:not([data-ds-coverage-year="${areale}"])` : ""}`, 0);
    if (scelto !== null && anno !== scelto && (b.type === "kpi" || b.data?.some((r) => Number.isInteger(r.year)))) serve(`${nome}, avviso sull'anno mostrato`, `${base} [data-ds-year-note]`);
    serve(`${nome}, titolo`, `${base} [data-ds-title]`);
    serve(`${nome}, piè con fonte e licenza`, `${base} .dcl-ds-frame-foot`);
    serve(`${nome}, nome di un indicatore`, `${base} .dcl-ds-kpi h3`, indicatori(b));
    serve(`${nome}, valore di un indicatore`, `${base} .dcl-ds-kpi-value`, indicatori(b));
    if (b.type !== "kpi" && (!atteso || vista === "tabella")) {
      serve(`${nome}, titolo della tabella`, `${base} [data-ds-table] caption`);
      serve(`${nome}, intestazione della tabella`, `${base} [data-ds-table] thead th`, 2);
      serve(`${nome}, cella della tabella`, `${base} [data-ds-table] tbody :is(th, td)`, celleAttese(b, scelto));
    }
  }
  serve("testo della pagina", TESTI, 0);
  return { grafici, obbligatori };
}
