/**
 * project-page.js — corpo dati di una pagina progetto.
 *
 * La pagina `.md` è generata da `scripts/build_projects.py` e porta titolo,
 * descrizione e meta statici. Qui stanno i numeri, calcolati dal catalogo a
 * runtime, come nelle pagine dataset e nelle schede.
 *
 * `html` arriva dalla pagina: nei moduli OF non è un globale.
 */
import { num } from "./format-utils.js";
import { resolveDataset } from "./i18n/routes.js";
import { normalizeLocale } from "./i18n/locale.js";

const compact = (value) => {
  if (value == null) return "\u2014";
  if (value >= 1e9) return `${(value / 1e9).toFixed(1).replace(".", ",")} mld`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1).replace(".", ",")} M`;
  if (value >= 1e3) return `${(value / 1e3).toFixed(0).replace(".", ",")} K`;
  return num(value);
};

const period = (p) => (p && p.start && p.end ? `${p.start}\u2013${p.end}` : "\u2014");

/**
 * Nome di una riga in inglese (U-05 lotto 3, B3): `name_en` della scheda se
 * esiste, altrimenti il nome originale, marcato `lang="it"` salvo che sia lo
 * slug (identificatore, mai marcato).
 */
function englishName(d, card) {
  if (card?.name_en) return { name: card.name_en, name_lang: "" };
  const name = card?.name || d.name;
  return { name, name_lang: name === d.slug || name === d.url_slug ? "" : "it" };
}

/**
 * Righe dei dataset di un progetto, con stato e pagina secondo il catalogo
 * Explorer. Esportata per la scheda progetto della shell (U-03), così la logica
 * resta una sola. In inglese il nome viene da `name_en` della scheda, con
 * `name_lang` per il fallback, e l'ordinamento segue la lingua.
 */
export function projectRows({ project, catalog, cards = {}, locale = "it" }) {
  const lang = normalizeLocale(locale);
  const byUrl = new Map((catalog.datasets || []).map((d) => [d.url_slug, d]));
  return project.datasets
    .map((d) => {
      const entry = byUrl.get(d.url_slug);
      return {
        ...d,
        // Il titolo editoriale della scheda vince sul nome tecnico del catalogo.
        ...(lang === "it" ? { name: cards[d.url_slug]?.name || d.name } : englishName(d, cards[d.url_slug])),
        // Lo stato pubblico è quello del catalogo Explorer: include le schede
        // generate da `catalog/cards/*.yml`, non solo i dataset pubblicati in ACB.
        published:
          entry && typeof entry.published === "boolean" ? entry.published : d.published,
        page_url: resolveDataset(entry).href,
      };
    })
    .sort((a, b) => Number(b.published) - Number(a.published) || a.name.localeCompare(b.name, lang));
}

/** Pagina di un'analisi collegata: quella del dataset nel catalogo, altrimenti la dashboard con lo stesso slug. */
export function analysisHref(slug, byUrl) {
  return resolveDataset(byUrl.get(slug)).href || resolveDataset({ url_slug: slug, has_page: true }).href;
}

export function projectPage({ html, project, catalog, cards = {} }) {
  if (!project) throw new Error("Progetto non trovato in projects.json");

  const byUrl = new Map((catalog.datasets || []).map((d) => [d.url_slug, d]));
  const rows = projectRows({ project, catalog, cards });
  const nPublished = rows.filter((d) => d.published).length;

  const analyses = (project.analyses || [])
    .map((a) => ({ ...a, url: analysisHref(a.slug, byUrl) }))
    .sort((a, b) => a.name.localeCompare(b.name, "it"));

  // Progetto storico senza dati nel registry: niente KPI a zero, solo il rimando.
  if (project.status === "reference") {
    return html`<div class="project-body">
      <p>${project.successor
        ? html`Per i dati e le analisi vedi <a href="/progetti/${project.successor}">${project.successor}</a>.`
        : "Nessun dato pubblicato per questo progetto."}</p>
    </div>`;
  }

  return html`<div class="project-body">
    <div class="grid grid-cols-4">
      <div class="card"><h3>Dataset</h3><span class="big">${project.n_datasets}</span></div>
      <div class="card"><h3>Pubblicati</h3><span class="big">${nPublished}</span></div>
      <div class="card"><h3>Righe clean</h3><span class="big">${compact(project.clean_rows)}</span></div>
      <div class="card"><h3>Periodo dichiarato</h3><span class="big">${period(project.period)}</span></div>
    </div>

    ${project.sources.length
      ? html`<p class="project-sources">Fonti: ${project.sources.join(", ")}</p>`
      : null}

    <h2>Dataset del progetto</h2>
    ${rows.length
      ? html`<table>
          <thead><tr><th>Dataset</th><th>Stato</th><th>Righe</th><th>Periodo</th><th></th></tr></thead>
          <tbody>${rows.map(
            (d) => html`<tr>
              <td>${d.name}</td>
              <td>${d.published ? "pubblicato" : "in incubazione"}</td>
              <td>${d.rows == null ? "\u2014" : num(d.rows)}</td>
              <td>${period(d.period)}</td>
              <td>${d.page_url ? html`<a href="${d.page_url}">apri</a>` : ""}</td>
            </tr>`
          )}</tbody>
        </table>`
      : html`<p>Nessun dataset registrato per questo repo.</p>`}

    <h2>Analisi collegate</h2>
    ${analyses.length
      ? html`<ul>${analyses.map(
          (a) => html`<li><a href="${a.url}">${a.name}</a></li>`
        )}</ul>`
      : html`<p>Nessuna pagina pubblicata: i dataset sono in incubazione.</p>`}
  </div>`;
}
