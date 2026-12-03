"""I path filter di pr-check devono coprire i contenuti istituzionali (U-04, finding Low di #322)."""

import re
from pathlib import Path

import yaml

WORKFLOW = Path(__file__).resolve().parent.parent / ".github/workflows/pr-check.yml"

# Voci gia' presenti prima di U-04: non devono sparire.
PREESISTENTI = {
    "package.json", "package-lock.json", "requirements.txt", "src/index.md",
    "src/cross-views/**", "src/data/**", "src/dataset/**", "src/temi/**", "src/schede/**",
    "src/import/**", "catalog/cards/**", "catalog/themes.json", "tests/**", "scripts/**",
    "observablehq.config.js", ".github/workflows/pr-check.yml", ".github/workflows/deploy.yml",
}

# Un file per ciascuna area introdotta da U-04: una modifica a soli contenuti deve far girare la CI.
CONTENUTI_U04 = [
    "src/chi-siamo.md",
    "src/community.md",
    "src/collaborazioni.md",
    "src/contatti.md",
    "src/style.css",
    "src/progetti/index.md",
    "src/progetti/ecosistema.md",
    "src/metodo/index.md",
    "src/metodo/documentazione/glossario.md",
    "src/metodo/documentazione/index.md",
    "catalog/projects/progetto-pilota.yml",
    "catalog/content-sources.json",
    "catalog/content-manifest.json",
]


def _paths() -> list[str]:
    data = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    # In YAML 1.1 la chiave `on` diventa True.
    trigger = data.get("on", data.get(True))
    return trigger["pull_request"]["paths"]


def _match(pattern: str, path: str) -> bool:
    """Glob nello stile dei path filter di GitHub: `*` non attraversa `/`, `**` si'."""
    regex = ""
    i = 0
    while i < len(pattern):
        if pattern.startswith("**", i):
            regex += ".*"
            i += 2
        elif pattern[i] == "*":
            regex += "[^/]*"
            i += 1
        else:
            regex += re.escape(pattern[i])
            i += 1
    return re.fullmatch(regex, path) is not None


def test_voci_preesistenti_invariate():
    assert PREESISTENTI <= set(_paths())


def test_contenuti_istituzionali_attivano_la_ci():
    paths = _paths()
    scoperti = [p for p in CONTENUTI_U04 if not any(_match(f, p) for f in paths)]
    assert not scoperti, f"non coperti dai path filter: {scoperti}"


def test_un_file_fuori_perimetro_non_attiva_la_ci():
    paths = _paths()
    assert not any(_match(f, "README.md") for f in paths)
    assert not any(_match(f, "docs/nota.md") for f in paths)
