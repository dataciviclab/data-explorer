/**
 * frames.mjs — cornici di pagina della shell (U-03) per le pagine il cui
 * contenuto resta quello attuale: guide, dataset, schede, temi, viste
 * incrociate.
 *
 * Trasposizione delle testate e delle colonne laterali di platform-prototype
 * (DatasetDetailPage.tsx, InstitutionalPages.tsx) costruite dai metadati già
 * esistenti (catalog.json, themes.json, content-manifest.json, front matter):
 * le pagine e i loro generatori non cambiano, i grafici e i filtri restano dove
 * sono. Download e licenze non verificati non compaiono: restano a I-12 (#14).
 */

import { counterpartHref, localizedHref, resolveDataset, routeById } from "../src/import/i18n/routes.js";
import { dict } from "../src/import/i18n/strings.js";
import { TEXT as DOC_TEXT } from "../src/import/pages/documentation.js";

const periodLabel = (p) => (p?.start ? (p.end && p.end !== p.start ? `${p.start}–${p.end}` : `${p.start}`) : "—");

/**
 * Approfondimenti delle guide per lingua (U-05 lotto 4): testi da
 * `src/import/pages/documentation.js`, percorsi dalla tabella delle rotte.
 */
function docRelated(locale) {
  return DOC_TEXT[locale].related.map(([id, label]) => {
    const [route, slug] = id.split(":");
    return [label, localizedHref(route === "guide" ? "documentation-guide" : route, locale, slug ? { slug } : {}).href];
  });
}
const EXPLORE_RELATED = [
  ["Esplora", "/esplora"],
  ["Catalogo dataset", "/catalogo"],
];

/**
 * Cornici delle pagine inglesi (U-05 lotto 3, B2): stessi campi delle cornici
 * italiane, testi per lingua dal dizionario (`frame`), percorsi dalla tabella
 * delle rotte. Si generano solo per le rotte tradotte.
 */
const relatedFor = (locale) => ["explorer", "catalog"].map((id) => [dict(locale).route[id], localizedHref(id, locale).href]);

/** Front matter minimale (chiave: valore e liste "- x") di un file Markdown. */
export function readFrontMatter(text) {
  const m = String(text).replace(/\r\n/g, "\n").match(/^---\n([\s\S]*?)\n---/);
  const data = {};
  if (!m) return data;
  let list = null;
  for (const line of m[1].split("\n")) {
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && list) { data[list].push(item[1].trim().replace(/^["']|["']$/g, "")); continue; }
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    list = null;
    if (kv[2] === "") { data[kv[1]] = []; list = kv[1]; } else data[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return data;
}

/**
 * Campo editoriale nella lingua della cornice: `<campo>_en` se esiste,
 * altrimenti l'italiano con `lang="it"`. In italiano solo la stringa
 * (cornice invariata).
 */
function localText(d, key, locale) {
  if (locale === "it") return { text: d[key] || "", lang: "" };
  if (d[`${key}_${locale}`]) return { text: d[`${key}_${locale}`], lang: "" };
  return { text: d[key] || "", lang: d[key] ? "it" : "" };
}
/** Destinazione nella lingua della cornice: controparte tradotta, altrimenti l'italiano con `hreflang`. */
function localHref(href, locale) {
  if (locale === "it" || !href) return { href, hreflang: "" };
  const en = counterpartHref(href, locale);
  return en ? { href: en, hreflang: "" } : { href, hreflang: "it" };
}

/**
 * Stato della licenza (LIC/R8) dal campo `license` di cards.json, unica fonte e
 * la stessa della provenienza nella scheda: la cornice non può contraddirla.
 * - scheda: `declared` o `notDeclared`;
 * - dashboard: `declaredInCard` se il dataset ha una scheda con licenza,
 *   altrimenti `unregistered` (il catalogo non ha un campo licenza).
 * Senza i dati della scheda lo stato non si deduce: `unregistered`.
 */
export function licenceState(card, kind) {
  if (kind === "scheda") return card ? (card.license ? "declared" : "notDeclared") : "unregistered";
  return card?.license ? "declaredInCard" : "unregistered";
}

function licenceNotice(state, card, d, F) {
  const L = F.licence[state];
  const notice = { title: L.title, text: L.text.replace("{license}", () => card?.license ?? ""), licence: { slug: d.url_slug || d.slug, name: card?.license || null } };
  if (state === "declaredInCard") notice.link = { text: L.cardLink, href: `/schede/${d.url_slug}` };
  return notice;
}

/** Altri dataset pubblicati dello stesso tema (al massimo 3), nella lingua della pagina. */
export function relatedDatasets(d, catalog, locale = "it") {
  const en = locale !== "it";
  return catalog.datasets
    .filter((x) => x !== d && x.published && resolveDataset(x).href && x.theme && x.theme === d.theme)
    .slice(0, 3)
    .map((x) => {
      const item = { title: x.name, sub: `${(x.source_id || "").toUpperCase()} · ${periodLabel(x.period)}`, href: resolveDataset(x).href };
      if (!en) return item;
      const name = localText(x, "name", locale);
      const target = localHref(item.href, locale);
      return { ...item, title: name.text, titleLang: name.lang, href: target.href, hreflang: target.hreflang };
    });
}

function datasetFrame(d, catalog, kind, locale = "it", cards = {}) {
  const F = dict(locale).datasetFrame;
  const card = Object.hasOwn(cards, d.url_slug) ? cards[d.url_slug] : null;
  const licence = licenceState(card, kind);
  const en = locale !== "it";
  const related = relatedDatasets(d, catalog, locale);
  const links = [];
  if (kind === "dataset" && d.has_card) links.push(["Scheda dataset (dizionario delle colonne)", `/schede/${d.url_slug}`]);
  const own = resolveDataset(d).href;
  if (kind === "scheda" && own) {
    const target = localHref(own, locale);
    links.push(en ? [F.datasetPage, target.href, target.hreflang] : [F.datasetPage, own]);
  }
  if (d.theme) {
    const theme = localText(d, "theme_name", locale);
    links.push(en
      ? [`${F.themePrefix}${theme.text}`, localizedHref("themes", locale, { slug: d.theme }).href, "", theme.lang]
      : [`${F.themePrefix}${d.theme_name}`, `/temi/${d.theme}`]);
  }
  const themeName = localText(d, "theme_name", locale);
  const name = localText(d, "name", locale);
  const lead = localText(d, "description", locale);
  const frame = {
    kind,
    meta: [en && themeName.text ? { text: themeName.text, lang: themeName.lang } : d.theme_name || F.noTheme, d.url_slug || d.slug, periodLabel(d.period)],
    eyebrow: null,
    title: kind === "scheda" ? `${F.cardTitle}${name.text}` : name.text,
    lead: lead.text,
    tags: (d.tags || []).slice(0, 6),
    notice: licenceNotice(licence, card, d, F),
    aside: {
      pending: { title: F.pendingTitle, text: F.pendingText },
      metadata: [
        ["Slug", d.url_slug || d.slug, true],
        [F.source, (d.source || d.source_id || "—").toUpperCase(), false],
        [F.coverage, periodLabel(d.period), true],
        [F.status, d.published ? F.published : F.incubating, false],
        // Dashboard: il nome della licenza sta anche qui, perché l'avviso si può chiudere.
        [F.license, licence === "declaredInCard" ? `${card.license} (${F.licence[licence].value})` : F.licence[licence].value, false],
        [F.updated, String(catalog.updated_at || "").slice(0, 10), true],
      ],
      links,
      list: related.length ? { title: F.listTitle, items: related } : null,
    },
  };
  if (en) {
    // Testi rimasti italiani nella cornice inglese: lingua dichiarata (D-G).
    if (name.lang) frame.titleParts = kind === "scheda" ? [[F.cardTitle, ""], [name.text, name.lang]] : [[name.text, name.lang]];
    if (lead.lang) frame.leadLang = lead.lang;
    if (frame.tags.length) frame.tagsLang = "it";
  }
  return frame;
}

/** Mappa path → cornice. */
export function buildFrames({ catalog, themes = [], manifest = { pages: [] }, crossViews = [], cards = {} }) {
  const frames = {};
  for (const p of manifest.pages || []) {
    frames[p.path] = {
      kind: "doc", eyebrow: DOC_TEXT.it.frameEyebrow, title: p.title, lead: p.description || "", prose: true,
      aside: { toc: true, related: docRelated("it") },
    };
  }
  // Guide inglesi (U-05 lotto 4): solo quelle tradotte (`pages_en` del manifest).
  for (const p of manifest.pages_en || []) {
    frames[p.path] = {
      kind: "doc", eyebrow: DOC_TEXT.en.frameEyebrow, title: p.title, lead: p.description || "", prose: true,
      aside: { toc: true, related: docRelated("en") },
    };
  }
  // L'indice della documentazione ha il suo template (DocumentationPage, build_docs.mjs).
  for (const d of catalog.datasets || []) {
    const { kind, href } = resolveDataset(d);
    if (kind === "unified") continue; // la pagina unificata ha la sua testata nel template
    if (kind === "dashboard") frames[href] = datasetFrame(d, catalog, "dataset", "it", cards);
    if (d.has_card && d.url_slug) frames[`/schede/${d.url_slug}`] = datasetFrame(d, catalog, "scheda", "it", cards);
    // Schede inglesi (U-05 lotto 3, B2.2): solo se la rotta è tradotta.
    if (d.has_card && d.url_slug && routeById("data-card")?.translated) {
      frames[localizedHref("data-card", "en", { slug: d.url_slug }).href] = datasetFrame(d, catalog, "scheda", "en", cards);
    }
  }
  frames["/schede/"] = {
    kind: "explore", eyebrow: dict("it").datasetFrame.cardsEyebrow, title: "Schede dataset", lead: "", aside: { related: EXPLORE_RELATED },
  };
  if (routeById("data-cards")?.translated) {
    frames[localizedHref("data-cards", "en").href] = {
      kind: "explore", eyebrow: dict("en").datasetFrame.cardsEyebrow, title: dict("en").route.dataCards, lead: "", aside: { related: relatedFor("en") },
    };
  }
  for (const t of themes) {
    const items = (t.datasets || [])
      .map((s) => catalog.datasets.find((d) => d.url_slug === s))
      .filter((d) => d && resolveDataset(d).href)
      .map((d) => ({ title: d.name, sub: `${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, href: resolveDataset(d).href }));
    frames[`/temi/${t.slug}`] = {
      kind: "theme", eyebrow: dict("it").frame.themeEyebrow, title: t.name, lead: t.description || "",
      // L'elenco dei dataset è già nella pagina del tema: qui solo i collegamenti.
      aside: { related: [...EXPLORE_RELATED, ...(items.length ? [] : [])] },
    };
    if (routeById("themes")?.translated) {
      // Nome e descrizione inglesi del tema (`*_en` di themes.json); senza
      // traduzione la cornice resta italiana, come i campi del catalogo.
      frames[localizedHref("themes", "en", { slug: t.slug }).href] = {
        kind: "theme", eyebrow: dict("en").frame.themeEyebrow, title: t.name_en || t.name, lead: t.description_en || t.description || "",
        aside: { related: relatedFor("en") },
      };
    }
  }
  for (const v of crossViews) {
    const items = (v.datasets || [])
      .map((s) => catalog.datasets.find((d) => d.slug === s || d.url_slug === s))
      .filter((d) => d && resolveDataset(d).href)
      .map((d) => ({ title: d.name, sub: `${(d.source_id || "").toUpperCase()} · ${periodLabel(d.period)}`, href: resolveDataset(d).href }));
    frames[v.path] = {
      kind: "crossview", eyebrow: "Data Explorer · vista incrociata", title: v.title, lead: v.description || "",
      meta: [v.source, v.period].filter(Boolean),
      aside: { list: items.length ? { title: "Dataset messi a confronto", items } : null, related: EXPLORE_RELATED },
    };
  }
  return frames;
}
