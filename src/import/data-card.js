/**
 * data-card.js — campi editoriali e avvisi della pagina scheda inglese
 * (`/en/data-cards/:slug`, U-05 lotto 3, B2.2, D-G).
 *
 * Il producer (`scripts/build_cards.py`) scrive in `cards.json` i campi
 * `<campo>_en` rivisti e i `warning_codes`; qui si sceglie il testo inglese se
 * esiste, altrimenti l'italiano marcato `lang="it"`. La pagina italiana non
 * usa questo modulo.
 */

/**
 * Testo di un campo editoriale: `<campo>_en` se scritto, altrimenti il campo
 * italiano con `lang="it"`. Stringa vuota se manca. Un testo originale già
 * inglese si dichiara nella scheda con `<campo>_en` uguale (D-G).
 */
export function cardField(card, key, html) {
  const translated = card?.[`${key}_en`];
  if (translated) return translated;
  const original = card?.[key];
  if (!original) return "";
  return html`<span lang="it">${original}</span>`;
}

/** Note «Limitations»: `notes_en` se completo, altrimenti le note italiane marcate. */
export function cardNotes(card, html) {
  const notes = card?.notes || [];
  const en = Array.isArray(card?.notes_en) && card.notes_en.length === notes.length ? card.notes_en : null;
  return notes.map((note, i) => (en ? html`<li>${en[i]}</li>` : html`<li lang="it">${note}</li>`));
}

// Testi inglesi degli avvisi del producer (G3, 16/12/2026; U05_LOTTO3_B2_TESTI_EN.md §4).
export const WARNING_TEXT_EN = {
  missing_description: () => "Dataset description not available.",
  missing_source: (card) => `Source name not available (source_id: ${card.source_id}).`,
  missing_license: () => "Licence not declared.",
  missing_title: () => "Editorial title not provided: using the catalogue name.",
  no_blocks: () => "No blocks defined: this sheet contains no charts.",
  missing_parquet: () => "Clean Parquet path not available.",
};

/**
 * Avvisi «Dataset sheet in preparation»: testo inglese per codice; un codice
 * sconosciuto (o uno snapshot senza `warning_codes`) mostra l'avviso italiano
 * con `lang="it"`.
 */
export function cardWarnings(card, html) {
  const warnings = card?.warnings || [];
  const codes = Array.isArray(card?.warning_codes) && card.warning_codes.length === warnings.length ? card.warning_codes : [];
  return warnings.map((text, i) => {
    const en = WARNING_TEXT_EN[codes[i]];
    const item = en ? en(card) : html`<span lang="it">${text}</span>`;
    return i ? [" ", item] : [item];
  }).flat();
}
