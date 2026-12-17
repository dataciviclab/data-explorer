"""Identità tra `build_page` (Python) e `renderProjectPage` (JS) in italiano.

U-05 lotto 3, B3, decisione P1 = A: la pagina progetto italiana resta generata
dal job dati con `build_page`; l'inglese usa il template JS
`src/import/pages/project.js`, trasposizione 1:1. Finché esistono due template
(FU-B3-TPL), questo test ne impedisce la deriva: in italiano il JS deve
produrre lo stesso Markdown di `build_page`, byte per byte,

- su progetti di prova costruiti con `build_projects` (attivo, riferimento con
  successore, con sito, con hook, senza fonti né dominio, nome con apostrofi e
  caratteri da escape, descrizione vuota);
- su tutti i progetti di `src/data/projects.json` quando lo snapshot è
  installato (44 su `4beb39b`).

Il rendering JS gira in un processo Node, senza rete.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

from src.data._projects import build_page, build_projects, parse_overrides

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://explorer.dataciviclab.org"
TEMPLATE = (ROOT / "src" / "import" / "pages" / "project.js").as_uri()
RENDER = (
    f'import {{ renderProjectPage }} from "{TEMPLATE}";\n'
    'let input = "";\n'
    "process.stdin.setEncoding(\"utf8\");\n"
    "for await (const chunk of process.stdin) input += chunk;\n"
    "const { projects, site } = JSON.parse(input);\n"
    'process.stdout.write(JSON.stringify(projects.map((p) => renderProjectPage(p, "it", site))));\n'
)

REGISTRY = {
    "updated_at": "2026-12-01T00:00:00",
    "repos": {
        "attivo": {
            "name": "Progetto «attivo» & co.",
            "description": "Descrizione con l'apostrofo, <tag> e \"virgolette\".",
            "url": "https://github.com/dataciviclab/attivo",
            "role": "dati",
            "domain": "finanza-pubblica",
        },
        "con-sito": {
            "description": "Progetto con dashboard esterna.",
            "url": "https://github.com/dataciviclab/con-sito",
            "role": "dati",
            "domain": "territorio-ambiente",
        },
        "senza-fonti": {
            "description": "",
            "url": "https://github.com/dataciviclab/senza-fonti",
            "role": "dati",
            "domain": None,
        },
    },
    "by_repo": {"attivo": ["ds_a", "ds_b"], "con-sito": ["ds_c"], "senza-fonti": []},
    "datasets": [
        {"slug": "ds_a", "name": "A", "published": True, "clean_rows": 10, "period": {"start": 2001, "end": 2010}, "source_id": "istat"},
        {"slug": "ds_b", "name": "B", "published": False, "clean_rows": 5, "period": {"start": 2005, "end": 2020}, "source_id": "mef"},
        {"slug": "ds_c", "name": "C", "published": True, "clean_rows": 1, "period": None, "source_id": "ispra"},
    ],
    "analyses": [{"slug": "an-1", "name": "Analisi"}],
    "analyses_by_dataset": {"ds_a": ["an-1"]},
}

OVERRIDES = {
    "attivo": parse_overrides(
        'name: "Progetto \\"attivo\\" & l\'altro"\nname_en: "Active project"\n'
        'hook: "Un gancio <breve>."\nhook_en: "A short hook."\nfeatured: true\n'
    ),
    "con-sito": parse_overrides('site: "https://example.org/dash?a=1&b=2"\n'),
    "storico": parse_overrides(
        'name: "Progetto storico"\ndescription: "Il primo."\ninclude: true\n'
        "status: reference\nsuccessor: attivo\n"
    ),
}


def _node() -> str:
    node = shutil.which("node")
    if not node:
        pytest.fail("node non trovato: il test di identità JS/Python richiede Node (CI offline: presente)")
    return node


def _render_js(projects: list[dict]) -> list[str]:
    run = subprocess.run(
        [_node(), "--input-type=module", "-e", RENDER],
        input=json.dumps({"projects": projects, "site": SITE}, ensure_ascii=False),
        capture_output=True,
        text=True,
        encoding="utf-8",
        cwd=ROOT,
        check=False,
    )
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


def _fixture_projects() -> list[dict]:
    registry = dict(REGISTRY)
    registry["repos"] = {**REGISTRY["repos"], "storico": {"url": "https://github.com/dataciviclab/storico", "role": "archivio"}}
    projects = build_projects(registry, OVERRIDES)
    assert {p["slug"] for p in projects} == {"attivo", "con-sito", "senza-fonti", "storico"}
    return projects


def test_template_js_identico_a_build_page_sui_progetti_di_prova():
    projects = _fixture_projects()
    expected = [build_page(p, SITE) for p in projects]
    assert _render_js(projects) == expected
    # Copertura dei casi: riferimento con successore, sito, hook, featured, dominio assente.
    joined = "".join(expected)
    for needle in ("Progetto storico di riferimento", 'href="/progetti/attivo"', "Apri il sito del progetto", "project-hook", "in evidenza", "<dd class=\"is-mono\">—</dd>", "&#x27;"):
        assert needle in joined, needle


def test_template_js_identico_a_build_page_senza_sito_pubblico():
    projects = _fixture_projects()
    run = subprocess.run(
        [_node(), "--input-type=module", "-e", RENDER],
        input=json.dumps({"projects": projects, "site": ""}, ensure_ascii=False),
        capture_output=True, text=True, encoding="utf-8", cwd=ROOT, check=False,
    )
    assert run.returncode == 0, run.stderr
    assert json.loads(run.stdout) == [build_page(p, "") for p in projects]


@pytest.mark.skipif(
    not (ROOT / "src" / "data" / "projects.json").exists(),
    reason="snapshot non installato: verifica sui progetti reali solo con src/data/projects.json",
)
def test_template_js_identico_a_build_page_sui_progetti_dello_snapshot():
    doc = json.loads((ROOT / "src" / "data" / "projects.json").read_text(encoding="utf-8"))
    projects = doc["projects"]
    cname = (ROOT / "static" / "CNAME").read_text(encoding="utf-8").strip()
    site = f"https://{cname}" if cname else ""
    expected = [build_page(p, site) for p in projects]
    rendered = _render_js(projects)
    different = [p["slug"] for p, a, b in zip(projects, rendered, expected) if a != b]
    assert different == []
    assert len(projects) >= 40, len(projects)
