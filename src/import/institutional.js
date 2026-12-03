/**
 * institutional.js — parti dinamiche delle pagine istituzionali (U-03),
 * trasposte da InstitutionalPages.tsx e ParticipationPages.tsx di
 * platform-prototype: schede dei membri (PersonCard), evidenze pubbliche delle
 * Collaborazioni, compositore della Domanda civica (ContactsPage).
 *
 * Solo dati reali: team.json (ruoli dei team GitHub), catalog.json,
 * projects.json. Campi mancanti omessi, mai inventati.
 */
/* global document, navigator, window */
import { icon } from "./icons.js";
import { num } from "./format-utils.js";

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);
const $ = (sel) => document.querySelector(sel);

export const ROLE_ORDER = ["maintainer", "core-contributor", "reviewer"];
export const ROLE_LABELS = { maintainer: "Maintainer", "core-contributor": "Core contributor", reviewer: "Reviewer" };

/** Iniziali come getInitials del prototipo: nome completo o visualizzato. */
export function initials(person) {
  const src = person.fullName || person.displayName || person.id || "";
  return src.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("") || "?";
}

/** PersonCard del prototipo, senza campi vuoti. */
export function personCard(p) {
  const primary = p.fullName?.trim() || p.displayName?.trim() || p.id;
  const secondary = p.fullName?.trim() && p.displayName?.trim() && p.fullName.trim().toLowerCase() !== p.displayName.trim().toLowerCase() ? p.displayName.trim() : "";
  const roles = ROLE_ORDER.filter((r) => (p.roles || []).includes(r));
  const links = [["github", "GitHub"], ["linkedin", "LinkedIn"], ["website", "Sito web"], ["other", "Profilo"]]
    .filter(([k]) => p.links?.[k])
    .map(([k, l]) => `<a class="dcl-person-link" href="${esc(p.links[k])}" target="_blank" rel="noopener noreferrer">${icon("globe")}<span>${l}</span>${icon("external-link", "dcl-icon is-xs")}</a>`);
  return `<article class="dcl-person">
    <div class="dcl-avatar-box" aria-hidden="true">${esc(initials(p))}</div>
    <div class="dcl-person-body">
      <div class="dcl-person-main">
        <div><h3 class="dcl-h3-base">${esc(primary)}</h3>${secondary ? `<div class="dcl-mono-12 is-muted">${esc(secondary)}</div>` : ""}</div>
        ${roles.length ? `<div class="dcl-person-roles" aria-label="Ruoli operativi GitHub">${roles.map((r) => `<span class="dcl-role-badge">${ROLE_LABELS[r]}</span>`).join("")}</div>` : ""}
        ${p.role?.trim() ? `<div class="dcl-text-xs is-strong">${esc(p.role)}</div>` : ""}
        ${p.bio?.trim() ? `<p class="dcl-text-xs">${esc(p.bio)}</p>` : ""}
        ${p.skills?.length ? `<div class="dcl-proj-topics">${p.skills.map((s) => `<span class="dcl-topic-chip is-static">${esc(s)}</span>`).join("")}</div>` : ""}
      </div>
      ${links.length ? `<div class="dcl-person-links">${links.join("")}</div>` : ""}
    </div>
  </article>`;
}

export function mountTeam(team) {
  const target = $("#dcl-team-members");
  if (!target) return;
  target.innerHTML = (team.members || []).filter((m) => m.public === true).map(personCard).join("");
}

/** Evidenze pubbliche: solo conteggi reali del catalogo (KPI_DATA del prototipo). */
export function collabEvidence({ catalog, projects }) {
  const list = projects.projects || [];
  return [
    { value: num(list.length), label: "Schede progetto", source: "src/data/projects.json" },
    { value: num(catalog.total), label: "Dataset nel catalogo", source: "src/data/catalog.json" },
    { value: num(catalog.published), label: "Dataset pubblicati", source: "src/data/catalog.json" },
    { value: num(catalog.datasets.filter((d) => d.has_card).length), label: "Schede dataset", source: "catalog/cards" },
  ];
}

export function mountCollabEvidence({ catalog, projects }) {
  const target = $("#dcl-collab-kpi");
  if (target) {
    target.innerHTML = collabEvidence({ catalog, projects }).map((k) => `<div class="dcl-box is-p4 is-gap-xs"><div class="dcl-kpi-big">${esc(k.value)}</div><div class="dcl-text-xs is-strong">${esc(k.label)}</div><div class="dcl-mono-10">${esc(k.source)}</div></div>`).join("");
  }
  const n = $("#dcl-collab-nproj");
  if (n) n.textContent = num((projects.projects || []).length);
}

/** Testo della Domanda civica (generatedMarkdown del prototipo). */
export function civicQuestionMarkdown({ title = "", territory = "", sources = "", context = "", date = "" }) {
  return [
    `## ${title.trim() || "[Titolo della domanda civica]"}`,
    "",
    `- **Ambito / Territorio:** ${territory.trim() || "Italia / da precisare"}`,
    `- **Fonti ipotizzate:** ${sources.trim() || "Da verificare in fase di scouting"}`,
    "- **Categoria GitHub Discussions:** Domanda",
    ...(date ? [`- **Data bozza:** ${date}`] : []),
    "",
    "### Contesto e rilevanza pubblica",
    context.trim() || "Descrivi cosa non sappiamo oggi e perché chiarirlo con dati pubblici è utile.",
  ].join("\n");
}

const MIN_TITLE = 10;
const URL_MAX = 6000;
const DISCUSSIONS_NEW = "https://github.com/orgs/dataciviclab/discussions/new?category=Domanda";

/** Validazione e link precompilato, come la versione precedente della pagina. */
export function composerState(fields) {
  const errors = [];
  if (fields.title.trim().length < MIN_TITLE) errors.push(`Il titolo deve avere almeno ${MIN_TITLE} caratteri.`);
  if (!fields.context.trim()) errors.push("Descrivi il contesto e la rilevanza pubblica.");
  const text = civicQuestionMarkdown(fields);
  const url = `${DISCUSSIONS_NEW}&title=${encodeURIComponent(fields.title.trim())}&body=${encodeURIComponent(text)}`;
  const valid = errors.length === 0;
  return { text, errors, valid, url: valid && url.length <= URL_MAX ? url : DISCUSSIONS_NEW, prefilled: valid && url.length <= URL_MAX };
}

export function mountComposer() {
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
    state = composerState({ ...fields, date });
    preview.textContent = state.text;
    open.href = state.url;
    open.querySelector("span").textContent = state.prefilled ? "Apri come Discussion su GitHub" : "Apri GitHub Discussions";
    const touched = Object.values(fields).some((v) => v.trim());
    msg.innerHTML = !touched ? "" : state.valid
      ? `<p class="is-ok">${state.prefilled ? "Pronto: puoi aprire la Discussion precompilata o copiare il testo." : "Testo troppo lungo per il link precompilato: copia il testo e incollalo in una nuova Discussion."}</p>`
      : `<ul>${state.errors.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>`;
  };
  Object.values(els).forEach((el) => el?.addEventListener("input", render));
  copy?.addEventListener("click", async () => {
    const label = copy.querySelector("span");
    try {
      await navigator.clipboard.writeText(state.text);
      copy.classList.add("is-copied");
      copy.innerHTML = `${icon("check")}<span>Copiato</span>`;
      window.setTimeout(() => { copy.classList.remove("is-copied"); copy.innerHTML = `${icon("copy")}<span>Copia</span>`; }, 2000);
    } catch {
      if (label) label.textContent = "Copia non riuscita: seleziona il testo";
    }
  });
  render();
}
