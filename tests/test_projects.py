"""Test per _projects.py — progetti derivati da ACB (repo = progetto).

Contratto:
  - entrano solo i repo con role pubblico (default ``dati``)
  - un override in catalog/projects/*.yml può rinominare, escludere, includere
  - KPI (dataset, pubblicati, righe, periodo) e schede collegate sono derivati
  - build_page produce frontmatter SEO statico + prosa, mai numeri scritti a mano
"""

import json

import pytest

from src.data._projects import (
    GENERATED_MARKER,
    build_page,
    build_projects,
    load_overrides,
    parse_overrides,
)

REGISTRY = {
    "updated_at": "2026-11-26T21:00:00",
    "repos": {
        "repo-dati": {
            "description": "Descrizione da GitHub",
            "url": "https://github.com/dataciviclab/repo-dati",
            "role": "dati",
            "domain": "finanza-pubblica",
            "n_datasets": 2,
            "n_published": 1,
        },
        "repo-infra": {
            "description": "Infrastruttura",
            "url": "https://github.com/dataciviclab/repo-infra",
            "role": "infra",
            "domain": None,
            "n_datasets": 1,
            "n_published": 0,
        },
        "repo-senza-dataset": {
            "description": "Vuoto",
            "url": "https://github.com/dataciviclab/repo-senza-dataset",
            "role": "dati",
            "domain": None,
            "n_datasets": 0,
            "n_published": 0,
        },
    },
    "by_repo": {
        "repo-dati": ["ds_a", "ds_b"],
        "repo-infra": ["ds_c"],
        "repo-senza-dataset": [],
    },
    "datasets": [
        {
            "slug": "ds_a",
            "name": "Dataset A",
            "url_slug": "ds-a",
            "published": True,
            "clean_rows": 1000,
            "period": {"start": 2020, "end": 2022},
        },
        {
            "slug": "ds_b",
            "name": "Dataset B",
            "url_slug": "ds-b",
            "published": False,
            "clean_rows": 500,
            "period": {"start": 2018, "end": 2021},
        },
        {
            "slug": "ds_c",
            "name": "Dataset C",
            "url_slug": "ds-c",
            "published": False,
            "clean_rows": 10,
            "period": None,
        },
    ],
    "analyses": [
        {"slug": "analisi-a", "name": "Analisi A"},
        {"slug": "analisi-orfana", "name": "Non collegata"},
    ],
    "analyses_by_dataset": {"ds_a": ["analisi-a"]},
}


class TestParseOverrides:
    def test_legge_scalari_e_booleani(self):
        data = parse_overrides(
            '# commento\nrepo: open-siope\nname: "La spesa"\nfeatured: true\nsite:\n'
        )
        # `site:` vuoto è `None` in YAML: i consumer usano `or ""`.
        assert data == {
            "repo": "open-siope",
            "name": "La spesa",
            "featured": True,
            "site": None,
        }

    def test_description_multilinea(self):
        """`|` è YAML: un parser riga per riga lo avrebbe troncato."""
        data = parse_overrides(
            "repo: x\ndescription: |\n  Prima riga.\n  Seconda riga.\n"
        )
        assert data["description"] == "Prima riga.\nSeconda riga.\n"

    def test_cancelletto_dentro_le_virgolette_non_e_un_commento(self):
        data = parse_overrides('repo: x\nname: "Enti #1 in Italia"\n')
        assert data["name"] == "Enti #1 in Italia"

    def test_cancelletto_fuori_dalle_virgolette_e_un_commento(self):
        data = parse_overrides("repo: x\nname: Enti # nota\n")
        assert data["name"] == "Enti"

    def test_booleani(self):
        data = parse_overrides("repo: x\nfeatured: false\ninclude: true\nexclude: false\n")
        assert data == {"repo": "x", "featured": False, "include": True, "exclude": False}

    def test_campo_sconosciuto_e_un_errore(self):
        with pytest.raises(ValueError, match="campi non ammessi"):
            parse_overrides("repo: x\nfeautred: true\n")

    def test_booleano_scritto_male_e_un_errore(self):
        with pytest.raises(ValueError, match="deve essere true/false"):
            parse_overrides('repo: x\nfeatured: "sì"\n')

    def test_file_non_mappa_e_un_errore(self):
        with pytest.raises(ValueError, match="mappa YAML"):
            parse_overrides("- repo\n- x\n")

    def test_load_overrides_riporta_il_file_rotto(self, tmp_path):
        (tmp_path / "rotto.yml").write_text("repo: x\nfeatured: forse\n", encoding="utf-8")
        with pytest.raises(ValueError, match="rotto.yml"):
            load_overrides(str(tmp_path))


class TestBuildProjects:
    def test_tiene_solo_i_ruoli_pubblici(self):
        projects = build_projects(REGISTRY)
        assert [p["slug"] for p in projects] == ["repo-dati", "repo-senza-dataset"]

    def test_deriva_kpi_e_periodo_dai_dataset(self):
        project = build_projects(REGISTRY)[0]
        assert project["n_datasets"] == 2
        assert project["n_published"] == 1
        assert project["clean_rows"] == 1500
        assert project["period"] == {"start": 2018, "end": 2022}
        assert [d["slug"] for d in project["datasets"]] == ["ds_a", "ds_b"]

    def test_collega_le_schede_pubbliche(self):
        project = build_projects(REGISTRY)[0]
        assert project["analyses"] == [{"slug": "analisi-a", "name": "Analisi A"}]

    def test_override_rinomina_e_arricchisce(self):
        projects = build_projects(
            REGISTRY,
            {"repo-dati": {"name": "Nome editoriale", "hook": "Perché conta", "featured": True}},
        )
        project = projects[0]
        assert project["name"] == "Nome editoriale"
        assert project["hook"] == "Perché conta"
        assert project["featured"] is True

    def test_override_puo_escludere_un_repo_pubblico(self):
        projects = build_projects(REGISTRY, {"repo-dati": {"exclude": True}})
        assert [p["slug"] for p in projects] == ["repo-senza-dataset"]

    def test_override_puo_includere_un_repo_non_pubblico(self):
        projects = build_projects(REGISTRY, {"repo-infra": {"include": True}})
        assert "repo-infra" in [p["slug"] for p in projects]


class TestBuildPage:
    def test_frontmatter_ha_titolo_e_meta_statici(self):
        project = build_projects(REGISTRY)[0]
        page = build_page(project, "https://explorer.example.org")
        assert page.startswith("---\n")
        front = page.split("---")[1]
        assert 'title: "repo-dati"' in front
        assert "og:title" in front
        assert "https://explorer.example.org/progetti/repo-dati" in front
        assert GENERATED_MARKER in page

    def test_prosa_statica_e_nessun_numero_digitato(self):
        project = build_projects(REGISTRY, {"repo-dati": {"description": "Testo pubblico"}})[0]
        page = build_page(project, "")
        assert "Testo pubblico" in page
        assert "Dataset A" not in page  # i dataset stanno nel JSON, non nel md
        assert json.dumps("repo-dati") in page  # il render passa lo slug


PILOTA = {
    "name": "Progetto pilota",
    "description": "Storico",
    "include": True,
    "featured": False,
    "status": "reference",
    "successor": "repo-dati",
}


class TestProgettoStorico:
    """Progetto storico di riferimento: nessun dato in ACB, URL preservato."""

    def test_parse_accetta_status_e_successor(self):
        data = parse_overrides("repo: x\nstatus: reference\nsuccessor: y\n")
        assert data["status"] == "reference"
        assert data["successor"] == "y"

    def test_status_sconosciuto_e_un_errore(self):
        with pytest.raises(ValueError, match="status"):
            parse_overrides("repo: x\nstatus: archiviato\n")

    def test_include_crea_il_progetto_anche_senza_registry(self):
        projects = build_projects(REGISTRY, {"progetto-pilota": PILOTA})
        pilota = next(p for p in projects if p["slug"] == "progetto-pilota")
        assert pilota["status"] == "reference"
        assert pilota["successor"] == "repo-dati"
        assert pilota["featured"] is False
        assert pilota["n_datasets"] == 0
        assert pilota["datasets"] == []

    def test_senza_include_non_compare(self):
        override = {**PILOTA, "include": False}
        projects = build_projects(REGISTRY, {"progetto-pilota": override})
        assert "progetto-pilota" not in [p["slug"] for p in projects]

    def test_successore_inesistente_ferma_il_build(self):
        override = {**PILOTA, "successor": "non-esiste"}
        with pytest.raises(ValueError, match="successor"):
            build_projects(REGISTRY, {"progetto-pilota": override})

    def test_i_progetti_normali_restano_attivi(self):
        project = build_projects(REGISTRY)[0]
        assert project["status"] == "active"
        assert project["successor"] == ""

    def test_pagina_dichiara_lo_stato_e_collega_il_successore(self):
        projects = build_projects(REGISTRY, {"progetto-pilota": PILOTA})
        pilota = next(p for p in projects if p["slug"] == "progetto-pilota")
        page = build_page(pilota, "https://explorer.example.org")
        assert "Progetto storico di riferimento" in page
        assert 'href="/progetti/repo-dati"' in page
        assert "https://explorer.example.org/progetti/progetto-pilota" in page

    def test_pagina_attiva_non_ha_la_nota_di_stato(self):
        page = build_page(build_projects(REGISTRY)[0], "")
        assert "Progetto storico" not in page
