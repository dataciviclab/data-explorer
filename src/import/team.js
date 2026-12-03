/**
 * team.js — rendering del team con avatar a iniziali.
 *
 * Nessuna foto finché il team non decide foto e profili (HANDOFF/CONTENT-GAPS del
 * prototipo). Si mostrano solo i membri con `public: true`; i campi mancanti
 * (qualifica, competenze, bio) sono omessi, mai inventati.
 *
 * `html` arriva dalla pagina: nei moduli OF non è un globale.
 */

export const ROLE_LABELS = {
  maintainer: "Maintainer",
  "core-contributor": "Core contributor",
  reviewer: "Reviewer",
};

/** Iniziali da un nome visualizzato: max 2 lettere, maiuscole. */
export function initials(name) {
  const parts = String(name || "")
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function publicMembers(team) {
  return (team.members || []).filter((m) => m.public === true);
}

export function teamGrid({ html, team }) {
  const members = publicMembers(team);
  return html`<ul class="dcl-team">${members.map(
    (m) => html`<li class="dcl-team-card">
      <span class="dcl-avatar" aria-hidden="true">${initials(m.fullName || m.displayName)}</span>
      <div>
        <strong>${m.fullName || m.displayName}</strong>
        <div class="dcl-team-roles">${(m.roles || []).map((r) => ROLE_LABELS[r] || r).join(" · ")}</div>
        ${m.links?.github
          ? html`<a href="${m.links.github}" rel="noopener">GitHub</a>`
          : ""}
      </div>
    </li>`
  )}</ul>`;
}
