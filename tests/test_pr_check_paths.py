"""Perimetro di pr-check sui contenuti istituzionali (U-04, finding Low di #322).

Origine U-04 (#323): i contenuti istituzionali devono far girare la CI, e un
file fuori dal sito (README, docs) non deve costare un build. Con la CI U-02
(accordo su platform-prototype#4) il filtro `paths` non c'è più: pr-check gira
per ogni PR e `classify` decide se serve il build di integrazione, l'unico
passo che legge GCS. Le due regole di U-04 restano, espresse sul classificatore.
"""

import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
WORKFLOW = ROOT / ".github/workflows/pr-check.yml"
sys.path.insert(0, str(ROOT / "scripts"))

import ci_classify  # noqa: E402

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


def _trigger() -> dict:
    data = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    # In YAML 1.1 la chiave `on` diventa True.
    return data.get("on", data.get(True))


def test_ogni_pr_su_main_attiva_la_ci():
    assert _trigger()["pull_request"] == {"branches": ["main"]}, "nessun filtro paths"


def test_contenuti_istituzionali_attivano_il_build_di_integrazione():
    entries = ci_classify.load_allowlist()
    for path in CONTENUTI_U04:
        assert ci_classify.classify([path], entries)["integration"] is True, path


def test_un_file_fuori_dal_sito_non_attiva_il_build():
    entries = ci_classify.load_allowlist()
    for path in ("README.md", "docs/nota.md"):
        assert ci_classify.classify([path], entries)["integration"] is False, path
