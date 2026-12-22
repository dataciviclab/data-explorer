/**
 * institutional.js — parti dinamiche delle pagine istituzionali (U-03),
 * trasposte da InstitutionalPages.tsx e ParticipationPages.tsx di
 * platform-prototype: schede dei membri (PersonCard), evidenze pubbliche delle
 * Collaborazioni, compositore della Domanda civica (ContactsPage).
 *
 * Solo dati reali: team.json (ruoli dei team GitHub), catalog.json,
 * projects.json. Campi mancanti omessi, mai inventati.
 *
 * U-05 (D-G, lotto 2): testi in oggetti `{it, en}` (`INST_TEXT`), lingua
 * passata dalla pagina; l'italiano resta il valore predefinito e invariato.
 */
/* global document, navigator, window */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";
import { normalizeLocale } from "./i18n/locale.js";
import { italianMarker } from "./i18n/strings.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);

export const ROLE_ORDER = ["maintainer", "core-contributor", "reviewer"];
export const ROLE_LABELS = { maintainer: "Maintainer", "core-contributor": "Core contributor", reviewer: "Reviewer" };

/** Testi delle parti dinamiche, IT/EN (en: platform-prototype, adattati a en-GB). */
export const INST_TEXT = {
  it: {
    website: "Sito web",
    profile: "Profilo",
    rolesAria: "Ruoli operativi GitHub",
    kpiProjects: "Schede progetto",
    kpiCatalog: "Dataset nel catalogo",
    kpiPublished: "Dataset pubblicati",
    kpiCards: "Schede dataset",
    srcProjects: "Catalogo progetti",
    srcCatalog: "Catalogo dataset",
    srcCards: "Schede dataset",
    mdTitle: "[Titolo della domanda civica]",
    mdScope: "Ambito / Territorio",
    mdScopeEmpty: "Italia / da precisare",
    mdSources: "Fonti ipotizzate",
    mdSourcesEmpty: "Da verificare in fase di scouting",
    mdCategory: "Categoria GitHub Discussions",
    mdDate: "Data bozza",
    mdContext: "Contesto e rilevanza pubblica",
    mdContextEmpty: "Descrivi cosa non sappiamo oggi e perché chiarirlo con dati pubblici è utile.",
    errTitle: "Il titolo deve avere almeno {n} caratteri.",
    errContext: "Descrivi il contesto e la rilevanza pubblica.",
    openPrefilled: "Apri come Discussion su GitHub",
    open: "Apri GitHub Discussions",
    ready: "Pronto: puoi aprire la Discussion precompilata o copiare il testo.",
    tooLong: "Testo troppo lungo per il link precompilato: copia il testo e incollalo in una nuova Discussion.",
    copy: "Copia",
    copied: "Copiato",
    copyFailed: "Copia non riuscita: seleziona il testo",
  },
  en: {
    website: "Website",
    profile: "Profile",
    rolesAria: "GitHub operational roles",
    kpiProjects: "Project sheets",
    kpiCatalog: "Datasets in the catalogue",
    kpiPublished: "Published datasets",
    kpiCards: "Dataset sheets",
    srcProjects: "Project catalogue",
    srcCatalog: "Dataset catalogue",
    srcCards: "Dataset sheets",
    mdTitle: "[Civic question title]",
    mdScope: "Scope / Territory",
    mdScopeEmpty: "Italy / to be defined",
    mdSources: "Suggested sources",
    mdSourcesEmpty: "To be assessed during scouting",
    mdCategory: "GitHub Discussions category",
    mdDate: "Draft date",
    mdContext: "Context and public relevance",
    mdContextEmpty: "Describe what we do not know today and why clarifying it with public data matters.",
    errTitle: "The title must be at least {n} characters long.",
    errContext: "Describe the context and its public relevance.",
    openPrefilled: "Open as a Discussion on GitHub",
    open: "Open GitHub Discussions",
    ready: "Ready: you can open the pre-filled Discussion or copy the text.",
    tooLong: "Text too long for the pre-filled link: copy it and paste it into a new Discussion.",
    copy: "Copy",
    copied: "Copied",
    copyFailed: "Copy failed: select the text",
  },
};
const tx = (locale) => INST_TEXT[normalizeLocale(locale)];

/** Iniziali come getInitials del prototipo: nome completo o visualizzato. */
export function initials(person) {
  const src = person.fullName || person.displayName || person.id || "";
  return src.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/**
 * Campo editoriale facoltativo di un profilo (role, bio, skills) nella lingua
 * della pagina. In inglese usa `<campo>_en` se presente; altrimenti mostra il
 * testo italiano con `lang="it"` e « · IT» nella lingua della pagina (fallback
 * dichiarato di D-G). Nessuna
 * traduzione inventata. In italiano: il campo com'è, markup invariato.
 */
export function profileField(p, key, locale = "it") {
  const en = normalizeLocale(locale) === "en" ? p[`${key}_en`] : undefined;
  const hasEn = Array.isArray(en) ? en.length > 0 : Boolean(en?.trim?.());
  if (hasEn) return { value: en, lang: "", marker: "" };
  const fallback = normalizeLocale(locale) !== "it";
  return { value: p[key], lang: fallback ? ' lang="it"' : "", marker: fallback ? `<span lang="${normalizeLocale(locale)}">${italianMarker(locale)}</span>` : "" };
}

/** PersonCard del prototipo, senza campi vuoti. */
export function personCard(p, locale = "it") {
  const T = tx(locale);
  const primary = p.fullName?.trim() || p.displayName?.trim() || p.id;
  const secondary = p.fullName?.trim() && p.displayName?.trim() && p.fullName.trim().toLowerCase() !== p.displayName.trim().toLowerCase() ? p.displayName.trim() : "";
  const roles = ROLE_ORDER.filter((r) => (p.roles || []).includes(r));
  const role = profileField(p, "role", locale);
  const bio = profileField(p, "bio", locale);
  const skills = profileField(p, "skills", locale);
  const links = [["github", "GitHub"], ["linkedin", "LinkedIn"], ["website", T.website], ["other", T.profile]]
    .filter(([k]) => p.links?.[k])
    .map(([k, l]) => `<a class="dcl-person-link" href="${esc(p.links[k])}" target="_blank" rel="noopener noreferrer">${icon("globe")}<span>${l}</span>${icon("external-link", "dcl-icon is-xs")}</a>`);
  return `<article class="dcl-person">
    <div class="dcl-avatar-box" aria-hidden="true">${esc(initials(p))}</div>
    <div class="dcl-person-body">
      <div class="dcl-person-main">
        <div><h3 class="dcl-h3-base">${esc(primary)}</h3>${secondary ? `<div class="dcl-mono-12 is-muted">${esc(secondary)}</div>` : ""}</div>
        ${roles.length ? `<div class="dcl-person-roles" aria-label="${T.rolesAria}">${roles.map((r) => `<span class="dcl-role-badge">${ROLE_LABELS[r]}</span>`).join("")}</div>` : ""}
        ${role.value?.trim() ? `<div class="dcl-text-xs is-strong"${role.lang}>${esc(role.value)}${role.marker}</div>` : ""}
        ${bio.value?.trim() ? `<p class="dcl-text-xs"${bio.lang}>${esc(bio.value)}${bio.marker}</p>` : ""}
        ${skills.value?.length ? `<div class="dcl-proj-topics"${skills.lang}>${skills.value.map((s) => `<span class="dcl-topic-chip is-static">${esc(s)}</span>`).join("")}${skills.marker}</div>` : ""}
      </div>
      ${links.length ? `<div class="dcl-person-links">${links.join("")}</div>` : ""}
    </div>
  </article>`;
}

export function mountTeam(team, locale = "it") {
  const target = $("#dcl-team-members");
  if (!target) return;
  target.innerHTML = (team.members || []).filter((m) => m.public === true).map((m) => personCard(m, locale)).join("");
}

/** Evidenze pubbliche: solo conteggi reali del catalogo (KPI_DATA del prototipo). */
export function collabEvidence({ catalog, projects, locale = "it" }) {
  const list = projects.projects || [];
  const T = tx(locale);
  return [
    { value: num(list.length, locale), label: T.kpiProjects, source: T.srcProjects },
    { value: num(catalog.total, locale), label: T.kpiCatalog, source: T.srcCatalog },
    { value: num(catalog.published, locale), label: T.kpiPublished, source: T.srcCatalog },
    { value: num(catalog.datasets.filter((d) => d.has_card).length, locale), label: T.kpiCards, source: T.srcCards },
  ];
}

export function mountCollabEvidence({ catalog, projects, locale = "it" }) {
  const target = $("#dcl-collab-kpi");
  if (target) {
    target.innerHTML = collabEvidence({ catalog, projects, locale }).map((k) => `<div class="dcl-box is-p4 is-gap-xs"><div class="dcl-kpi-big">${esc(k.value)}</div><div class="dcl-text-xs is-strong">${esc(k.label)}</div><div class="dcl-mono-10">${esc(k.source)}</div></div>`).join("");
  }
  const n = $("#dcl-collab-nproj");
  if (n) n.textContent = num((projects.projects || []).length, locale);
}

/** Testo della Domanda civica (generatedMarkdown del prototipo). */
export function civicQuestionMarkdown({ title = "", territory = "", sources = "", context = "", date = "" }, locale = "it") {
  const T = tx(locale);
  // «Domanda» è il nome reale della categoria su GitHub: resta in italiano.
  return [
    `## ${title.trim() || T.mdTitle}`,
    "",
    `- **${T.mdScope}:** ${territory.trim() || T.mdScopeEmpty}`,
    `- **${T.mdSources}:** ${sources.trim() || T.mdSourcesEmpty}`,
    `- **${T.mdCategory}:** Domanda`,
    ...(date ? [`- **${T.mdDate}:** ${date}`] : []),
    "",
    `### ${T.mdContext}`,
    context.trim() || T.mdContextEmpty,
  ].join("\n");
}

const MIN_TITLE = 10;
const URL_MAX = 6000;
const DISCUSSIONS_NEW = "https://github.com/orgs/dataciviclab/discussions/new?category=Domanda";

/** Validazione e link precompilato, come la versione precedente della pagina. */
export function composerState(fields, locale = "it") {
  const T = tx(locale);
  const errors = [];
  if (fields.title.trim().length < MIN_TITLE) errors.push(T.errTitle.replace("{n}", MIN_TITLE));
  if (!fields.context.trim()) errors.push(T.errContext);
  const text = civicQuestionMarkdown(fields, locale);
  const url = `${DISCUSSIONS_NEW}&title=${encodeURIComponent(fields.title.trim())}&body=${encodeURIComponent(text)}`;
  const valid = errors.length === 0;
  return { text, errors, valid, url: valid && url.length <= URL_MAX ? url : DISCUSSIONS_NEW, prefilled: valid && url.length <= URL_MAX };
}

export function mountComposer(locale = "it") {
  const T = tx(locale);
  const ids = { title: "#dcl-q-title", territory: "#dcl-q-territory", sources: "#dcl-q-sources", context: "#dcl-q-context" };
  const els = Object.fromEntries(Object.entries(ids).map(([k, s]) => [k, $(s)]));
  const preview = $("#dcl-q-preview");
  const open = $("#dcl-q-open");
  const copy = $("#dcl-q-copy");
  const msg = $("#dcl-q-validation");
  if (!preview) return;
  const date = new Date().toISOString().slice(0, 10);
  let state;
  const render = () => {
    const fields = Object.fromEntries(Object.entries(els).map(([k, el]) => [k, el?.value || ""]));
    state = composerState({ ...fields, date }, locale);
    preview.textContent = state.text;
    open.href = state.url;
    open.querySelector("span").textContent = state.prefilled ? T.openPrefilled : T.open;
    const touched = Object.values(fields).some((v) => v.trim());
    msg.innerHTML = !touched ? "" : state.valid
      ? `<p class="is-ok">${state.prefilled ? T.ready : T.tooLong}</p>`
      : `<ul>${state.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
  };
  Object.values(els).forEach((el) => el?.addEventListener("input", render));
  copy?.addEventListener("click", async () => {
    const label = copy.querySelector("span");
    try {
      await navigator.clipboard.writeText(state.text);
      copy.classList.add("is-copied");
      copy.innerHTML = `${icon("check")}<span>${T.copied}</span>`;
      window.setTimeout(() => { copy.classList.remove("is-copied"); copy.innerHTML = `${icon("copy")}<span>${T.copy}</span>`; }, 2000);
    } catch {
      if (label) label.textContent = T.copyFailed;
    }
  });
  render();
}
