/**
 * Attribuzione delle geometrie: decide la provenienza dei confini
 * (`src/import/geometrie.js`), non il livello territoriale. Una geometria
 * senza voce nel registro fa fallire il controllo CI e nel sito non viene
 * disegnata, senza toccare gli altri blocchi: mai un'attribuzione predefinita.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, resolve } from "node:path";
import { JSDOM } from "jsdom";
import { html } from "htl";

import { controllaSito, erroriGeometrie, sorgenti } from "./geometrie-check.mjs";
import { GEO, BLOCKS, render } from "./blocks-dom-parity.mjs";
import { GEOMETRIE, avvisoGeometria, confiniMappa, geometria } from "../src/import/geometrie.js";
import { renderDataCardPage } from "../src/import/pages/data-card.js";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (rel) => readFileSync(join(ROOT, rel), "utf-8");
const GISCO = "gisco-nuts3-2021-60m";
const ISTAT = "istat-regioni-2026";
const AVVISO = {
  it: "© EuroGeographics per i limiti amministrativi",
  en: "© EuroGeographics for the administrative boundaries",
};

/** File di ogni voce; `file: null` = caricato dalla pagina senza registro, il nome è l'id. */
const FILES = Object.entries(GEOMETRIE).map(([id, g]) => g.file ?? `${id}.json`);

const mappa = (level) => BLOCKS.filter((b) => b.type === "map" && b.level === level && b.data.length);

/** HTML di una mappa con la geometria indicata per ogni livello. */
async function disegna(level, geometrie, extra = {}) {
  const states = await render(ROOT, { geo: { ...GEO, geometrie }, ...extra }, mappa(level));
  return new JSDOM(states["anno:null"]).window.document;
}

describe("avviso sotto la mappa: decide la provenienza della geometria", () => {
  for (const locale of ["it", "en"]) {
    it(`NUTS 3 con geometria GISCO (${locale}): avviso dopo legenda e mappa, nella lingua della pagina`, async () => {
      const doc = await disegna("nuts3", { nuts3: GISCO }, { locale });
      const p = [...doc.querySelectorAll(".dcl-map-credit")];
      assert.equal(p.length, 1);
      assert.equal(p[0].textContent, AVVISO[locale]);
      assert.equal(p[0].closest("[lang]"), null, "nessun lang diverso da quello della pagina");
      const figure = [doc.querySelector(".dcl-map-box"), doc.querySelector(".dcl-map-legend")];
      assert.ok(figure.length);
      for (const f of figure) assert.ok(f.compareDocumentPosition(p[0]) & 4, "l'avviso segue legenda e mappa");
      assert.equal(p[0].closest("svg, title"), null, "testo della pagina, non del tooltip");
    });
  }

  it("NUTS 3 con geometria aperta: nessun avviso", async () => {
    const doc = await disegna("nuts3", { nuts3: ISTAT });
    assert.ok(doc.querySelector("svg"));
    assert.doesNotMatch(doc.body.innerHTML, /EuroGeographics|dcl-map-credit/);
  });

  it("altro livello con geometria GISCO: avviso presente", async () => {
    const doc = await disegna("regioni", { regioni: GISCO });
    assert.equal(doc.querySelector(".dcl-map-credit")?.textContent, AVVISO.it);
  });

  it("mappa regionale con geometria ISTAT: nessun avviso", async () => {
    for (const locale of ["it", "en"]) {
      const doc = await disegna("regioni", { regioni: ISTAT }, { locale });
      assert.ok(doc.querySelector("svg"));
      assert.doesNotMatch(doc.body.innerHTML, /EuroGeographics|dcl-map-credit/);
    }
  });
});

/** Esegue `fn` raccogliendo i messaggi di `console.error`. */
async function conErrori(fn) {
  const errors = [];
  const prev = console.error;
  console.error = (...args) => errors.push(args.join(" "));
  try {
    return { out: await fn(), errors };
  } finally {
    console.error = prev;
  }
}

describe("geometria non registrata: mappa nascosta, pagina intatta", () => {
  const CASI = [
    ["id sconosciuto", "nuts3", { nuts3: "sconosciuta" }],
    ["id sconosciuto, regioni", "regioni", { regioni: "sconosciuta" }],
    ["id mancante", "nuts3", {}],
    ["id mancante, regioni", "regioni", {}],
    ["id undefined", "nuts3", { nuts3: undefined }],
    ["nessuna dichiarazione", "nuts3", undefined],
    ["nome ereditato da Object", "nuts3", { nuts3: "toString" }],
  ];
  for (const [nome, level, geometrie] of CASI) {
    it(`${nome}: né titolo, né legenda, né mappa, né avviso; errore in console`, async () => {
      for (const locale of ["it", "en"]) {
        const { out: doc, errors } = await conErrori(() => disegna(level, geometrie, { locale }));
        assert.equal(doc.body.textContent.trim(), "", "nessun testo");
        assert.equal(doc.body.querySelectorAll("*").length, 0, "nessun elemento");
        assert.ok(errors.length && errors.every((e) => /geometria non registrata/.test(e)));
      }
    });
  }

  it("gli altri blocchi restano visibili, identici e nello stesso ordine", async () => {
    const geometrie = { regioni: ISTAT, nuts3: "sconosciuta" };
    const { out } = await conErrori(() => render(ROOT, { geo: { ...GEO, geometrie } }));
    const attesi = await render(ROOT, {}, BLOCKS.filter((b) => !(b.type === "map" && b.level === "nuts3")));
    const titoli = (h) => [...new JSDOM(h).window.document.querySelectorAll("h2")].map((x) => x.textContent);
    // Solo elementi: i nodi segnaposto di htl non sono contenuto.
    const pulito = (h) => h.replace(/<!--[\s\S]*?-->/g, "");
    for (const stato of Object.keys(attesi)) {
      assert.equal(pulito(out[stato]), pulito(attesi[stato]), stato);
      assert.ok(titoli(out[stato]).length > 5);
      assert.ok(!titoli(out[stato]).includes("Furti per regione"));
    }
  });

  it("Provenienza: nessuna voce per una geometria non registrata", () => {
    assert.deepEqual(confiniMappa({ nuts3: "sconosciuta", regioni: undefined }, "it", html), []);
  });
});

describe("controllo CI: ogni geometria del sito è registrata", () => {
  const DATA = join(ROOT, "src/data");

  it("passa con il codice reale e copre tutte le chiamate ai blocchi", async () => {
    assert.deepEqual(await controllaSito(ROOT, GEOMETRIE), []);
    const conBlocchi = (await sorgenti(ROOT)).filter(([, text]) => /\b(?:renderBlocks?|mountDatasetDetail)\(/.test(text)).map(([where]) => where);
    for (const atteso of ["dataset/anac-bandi-gara.md", 'import/pages/data-card.js renderDataCardPage("it")', 'import/pages/data-card.js renderDataCardPage("en")']) assert.ok(conBlocchi.includes(atteso), atteso);
  });

  it("fallisce con una pagina che usa una geometria non registrata", () => {
    const text = read("tests/fixtures/geometria-non-registrata.md");
    const errors = erroriGeometrie("fixture", text, GEOMETRIE, DATA);
    assert.equal(errors.length, 2);
    assert.match(errors[0], /file di confini senza voce: confini-non-registrati\.geojson/);
    assert.match(errors[1], /geometria senza voce: "geometria-non-registrata"/);
  });

  it("fallisce se una voce in uso viene tolta dal registro", async () => {
    for (const id of Object.keys(GEOMETRIE)) {
      const senza = Object.fromEntries(Object.entries(GEOMETRIE).filter(([k]) => k !== id));
      assert.ok((await controllaSito(ROOT, senza)).length, id);
    }
  });

  it("fallisce se l'id manca o non è scritto per esteso", () => {
    const pagina = (riga) => `${riga}\nrenderBlocks(card.blocks, { html, geo });`;
    assert.match(erroriGeometrie("p", pagina(""), GEOMETRIE, DATA)[0], /senza dichiarare la geometria/);
    assert.match(erroriGeometrie("p", pagina("geometrie.nuts3 = undefined;"), GEOMETRIE, DATA)[0], /geometria senza voce: undefined/);
    assert.match(erroriGeometrie("p", pagina("geometrie.nuts3 = scelta;"), GEOMETRIE, DATA)[0], /geometria senza voce: scelta/);
    assert.deepEqual(erroriGeometrie("p", pagina(`geometrie.nuts3 = "${GISCO}";`), GEOMETRIE, DATA), []);
  });

  it("ogni livello di mappa delle schede ha una geometria dichiarata nella pagina", () => {
    const md = renderDataCardPage("it");
    const dir = join(ROOT, "catalog/cards");
    let mappe = 0;
    const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.ya?ml$/i.test(e.name));
    for (const { name: f, parentPath } of files) {
      for (const blocco of readFileSync(join(parentPath, f), "utf-8").split(/^ {2}- /m).filter((b) => /^type: map\b/m.test(b))) {
        const livello = blocco.match(/^\s+level:\s*(\w+)/m)?.[1] ?? "regioni";
        assert.ok(md.includes(`geometrie.${livello} = "`), `${f}: livello ${livello}`);
        mappe += 1;
      }
    }
    assert.ok(mappe >= 3);
  });
});

describe("registro delle geometrie", () => {
  it("ogni file di confini in src/data ha una voce, e ogni voce il suo file", () => {
    assert.equal(new Set(FILES).size, FILES.length);
    for (const f of FILES) assert.ok(existsSync(join(ROOT, "src/data", f)), f);
    const geo = readdirSync(join(ROOT, "src/data")).filter((f) => /\.(geojson|topojson)$/.test(f));
    // I .json con geometrie si riconoscono dal contenuto, non dal nome.
    const json = readdirSync(join(ROOT, "src/data")).filter((f) => f.endsWith(".json") && /^\s*\{\s*"type"\s*:\s*"(FeatureCollection|Topology)"/.test(read(`src/data/${f}`).slice(0, 200)));
    assert.ok(geo.length >= 2);
    assert.deepEqual([...geo, ...json].filter((f) => !FILES.includes(f)), []);
  });

  it("ogni voce ha tutti i campi; l'avviso, se c'è, è nelle due lingue con le condizioni", () => {
    const campi = Object.keys(GEOMETRIE[GISCO]).sort();
    for (const [id, g] of Object.entries(GEOMETRIE)) {
      assert.deepEqual(Object.keys(g).sort(), campi, id);
      assert.ok(g.ridistribuzione, id);
      if (g.avviso) assert.ok(g.avviso.it && g.avviso.en && g.condizioni, id);
    }
    assert.equal(avvisoGeometria(GISCO), AVVISO.it);
    assert.equal(avvisoGeometria(GISCO, "en"), AVVISO.en);
    assert.equal(geometria(GISCO).ridistribuzione, "da chiarire");
    assert.equal(geometria("italy-regions").fonte, null, "origine non dimostrata: nessuna attribuzione");
  });
});

describe("scheda: voce «Confini della mappa» in Provenienza", () => {
  const voci = (ids, locale) => {
    const dom = new JSDOM("<!DOCTYPE html><body></body>");
    const keys = ["document", "Node", "Element", "HTMLElement", "DocumentFragment", "Text", "NodeList", "HTMLCollection"];
    const prev = Object.fromEntries(keys.map((k) => [k, globalThis[k]]));
    for (const k of keys) globalThis[k] = dom.window[k];
    try {
      const ul = dom.window.document.createElement("ul");
      ul.append(html`${confiniMappa(ids, locale, html)}`);
      return [...ul.querySelectorAll("li")];
    } finally {
      for (const k of keys) globalThis[k] = prev[k];
    }
  };
  const TESTO = {
    it: "Confini della mappa: Eurostat/GISCO, NUTS 2021, scala 1:60M, geometria semplificata. © EuroGeographics per i limiti amministrativi. Uso non commerciale: condizioni",
    en: "Map boundaries: Eurostat/GISCO, NUTS 2021, 1:60M scale, simplified geometry. © EuroGeographics for the administrative boundaries. Non-commercial use: terms",
  };

  for (const locale of ["it", "en"]) {
    it(`testo approvato e link alle condizioni (${locale})`, () => {
      const [li, ...altre] = voci({ nuts3: GISCO, regioni: ISTAT }, locale);
      assert.equal(altre.length, 0, "una sola voce: ISTAT non ne ha");
      assert.equal(li.textContent, TESTO[locale]);
      assert.equal(li.querySelector("a").getAttribute("href"), "https://ec.europa.eu/eurostat/web/gisco/geodata/statistical-units");
    });

    it(`la pagina (${locale}) dichiara la geometria che carica`, () => {
      const md = renderDataCardPage(locale);
      for (const [livello, id] of [["nuts3", GISCO], ["regioni", ISTAT]]) {
        const i = md.indexOf(`geometrie.${livello} = "${id}"`);
        assert.ok(i > 0, livello);
        assert.ok(md.slice(i, i + 200).includes(`data/${GEOMETRIE[id].file}")`), `${livello}: file della voce`);
      }
      assert.ok(md.includes(`confiniMappa(geometrie, "${locale}", html)`));
    });
  }

  it("senza mappa o con sola geometria ISTAT: nessuna voce", () => {
    assert.equal(voci({}, "it").length, 0);
    assert.equal(voci({ regioni: ISTAT }, "it").length, 0);
  });
});

describe("pagine istituzionali e documenti", () => {
  it("Chi siamo e About: eccezione per i confini di terzi nella sezione Licenza", () => {
    const licenza = (f) => read(f).split('<div id="licenza"')[1].split("</div>")[0];
    assert.ok(licenza("src/chi-siamo.md").includes("I confini geografici di terzi seguono le condizioni di chi li pubblica e non rientrano nelle licenze del Lab. Mappe europee NUTS: © EuroGeographics per i limiti amministrativi, solo uso non commerciale."));
    assert.ok(licenza("src/en/about.md").includes("Third-party geographic boundaries follow their publishers' terms and are not covered by the Lab's licences. European NUTS maps: © EuroGeographics for the administrative boundaries, non-commercial use only."));
  });

  it("nessun documento attribuisce CC BY 4.0 alla geometria NUTS", () => {
    const nuts = read("docs/data-loader.md").split("### `nuts3-2021-60M.geojson`")[1].split("### ")[0];
    assert.doesNotMatch(nuts, /CC BY/);
    assert.match(nuts, /\*\*Ridistribuzione\*\*: da chiarire/);
    const riga = read("NOTICE.md").split("\n").find((l) => l.includes("`src/data/nuts3-2021-60M.geojson`"));
    assert.doesNotMatch(riga, /CC BY/);
    assert.match(riga, /Non ancora chiarita/);
    for (const f of FILES) assert.ok(read("NOTICE.md").includes(`src/data/${f}`), f);
  });
});
