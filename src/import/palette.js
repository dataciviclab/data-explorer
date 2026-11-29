/**
 * palette.js — palette dati del Lab. **Generato, non modificare a mano.**
 *
 * Fonte: lab-ops/standards/data-palette.json
 * sha256: 8ce712dcf408d5c4a61d92d1e227680d28cec148e100625dc07bd855d3d49409
 * Regole: lab-ops/standards/data-palette.md
 *
 * L'accento di marca NON è un colore di serie (lab-ops#114): per i dati si
 * usano gli slot categoriali, non #2563EB / #60A5FA.
 * Da rigenerare quando cambia data-palette.json (header + sha restano qui).
 */

export const source = {
  repo: "dataciviclab/lab-ops",
  path: "standards/data-palette.json",
  sha256: "8ce712dcf408d5c4a61d92d1e227680d28cec148e100625dc07bd855d3d49409",
  measured_at: "2026-11-25",
};

export const categorical = {
  "light": [
    "#3263C3",
    "#763DA2",
    "#9C2A67",
    "#CD5632",
    "#AF7300",
    "#456C00",
    "#009069",
    "#0088B1"
  ],
  "dark": [
    "#5488EC",
    "#DFA7FF",
    "#D25D96",
    "#DB623F",
    "#BC7F00",
    "#A8D75C",
    "#00E5B8",
    "#00A1CB"
  ]
};

export const sequential = {
  "light": [
    "#B9EBFF",
    "#99CAFF",
    "#7AA9FF",
    "#5C89DC",
    "#3F6ABA",
    "#244B99",
    "#082E79"
  ],
  "dark": [
    "#001F6A",
    "#173D8A",
    "#335CAB",
    "#4F7BCD",
    "#6D9BF0",
    "#8CBCFF",
    "#ADDEFF"
  ]
};

export const diverging = {
  "light": [
    "#1E4798",
    "#4D7AD0",
    "#7FB0FF",
    "#E2E8F0",
    "#F09B48",
    "#B76600",
    "#803400"
  ],
  "dark": [
    "#A4D7FF",
    "#6999F0",
    "#325DB0",
    "#E2E8F0",
    "#974900",
    "#D7842D",
    "#FFC171"
  ]
};

export const semantic = {
  "verificato": "#0F766E",
  "attenzione": "#A16207",
  "allerta": "#E11D48",
  "sconosciuto": "#64748B"
};

/** Sottoinsieme a 6 slot, sicuro per deuteranopia (da data-palette.md). */
export const cvdSafe = [
  "#3263C3",
  "#9C2A67",
  "#AF7300",
  "#456C00",
  "#009069",
  "#0088B1"
];

/** Variante attiva: segue `prefers-color-scheme` come il tema del sito. */
export function scheme() {
  if (typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

/** Colore categoriale per indice (cicla sugli 8 slot). */
export function seriesColor(index = 0) {
  const slots = categorical[scheme()];
  return slots[index % slots.length];
}
