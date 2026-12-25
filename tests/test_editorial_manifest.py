"""Test per scripts/build_editorial_manifest.py — contratto editoriale DE → ACB.

Copre senza rete: forma del manifest, risoluzione dello stato, fallback del
dataset, determinismo, invarianti di unicità e copertura dei file reali.
"""

import json
import subprocess

import pytest
import yaml
from scripts import build_editorial_manifest as bem

PAGE = """---
title: "Bandi di gara"
description: "Lotti e importi"
source: "ANAC"
period: "2016–2025"
dataset_slug: anac_bandi_gara
data_driven: true
---

# Corpo della pagina
"""

CARD = """dataset: anac_bandi_gara
title: "Bandi di gara ANAC"
description: "Lotti, importi e procedure."
source: "ANAC"
blocks:
  - type: kpi
    mart: anac_bandi_gara__mart_annuale
"""

THEMES = {
    "schema_version": 1,
    "temi": [
        {
            "slug": "finanza-pubblica",
            "name": "Finanza pubblica",
            "icon": "💰",
            "description": "Entrate e tributi",
            "categories": ["appalti"],
            "intro": "Testo di apertura.",
        }
    ],
}


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


@pytest.fixture
def repo(tmp_path):
    _write(tmp_path / "src" / "dataset" / "anac-bandi-gara.md", PAGE)
    _write(tmp_path / "catalog" / "cards" / "appalti-pubblici" / "anac-bandi-gara.yml", CARD)
    _write(tmp_path / "catalog" / "themes.json", json.dumps(THEMES, ensure_ascii=False))
    return tmp_path


def _build(root):
    return bem.build_manifest(
        pages_dir=root / "src" / "dataset",
        cards_dir=root / "catalog" / "cards",
        themes_path=root / "catalog" / "themes.json",
        root=root,
    )


class TestBuildManifest:
    def test_page_fields(self, repo):
        page = _build(repo)["pages"][0]
        assert page == {
            "slug": "anac-bandi-gara",
            "url_slug": "anac-bandi-gara",
            "title": "Bandi di gara",
            "description": "Lotti e importi",
            "datasets": ["anac_bandi_gara"],
            "status": "published",
            "data_driven": True,
            "source": "ANAC",
            "period": "2016–2025",
        }

    def test_card_fields(self, repo):
        card = _build(repo)["cards"][0]
        assert card == {
            "slug": "anac-bandi-gara",
            "dataset": "anac_bandi_gara",
            "title": "Bandi di gara ANAC",
            "description": "Lotti, importi e procedure.",
            "source": "ANAC",
        }

    def test_themes_preserved(self, repo):
        manifest = _build(repo)
        assert manifest["themes"] == THEMES["temi"]
        assert manifest["schema_version"] == bem.SCHEMA_VERSION

    def test_provenance_covers_every_source(self, repo):
        manifest = _build(repo)
        assert [item["path"] for item in manifest["provenance"]] == [
            "catalog/cards/appalti-pubblici/anac-bandi-gara.yml",
            "catalog/themes.json",
            "src/dataset/anac-bandi-gara.md",
        ]
        assert all(len(item["sha256"]) == 64 for item in manifest["provenance"])

    def test_dataset_fallback_uses_file_name(self, repo):
        _write(repo / "src" / "dataset" / "un-altra-pagina.md", "---\ntitle: X\n---\n")
        pages = {page["slug"]: page for page in _build(repo)["pages"]}
        assert pages["un-altra-pagina"]["datasets"] == ["un_altra_pagina"]

    def test_template_page_is_skipped(self, repo):
        _write(repo / "src" / "dataset" / "TEMPLATE.md", "---\ntitle: X\n---\n")
        assert [page["slug"] for page in _build(repo)["pages"]] == ["anac-bandi-gara"]

    @pytest.mark.parametrize(
        ("frontmatter", "expected"),
        [
            ({"title": "X", "status": "draft", "data_driven": True}, "draft"),
            ({"title": "X", "data_driven": True}, "published"),
            ({"title": "X"}, "active"),
        ],
    )
    def test_status_resolution(self, repo, frontmatter, expected):
        body = "---\n" + yaml.safe_dump(frontmatter) + "---\n"
        _write(repo / "src" / "dataset" / "anac-bandi-gara.md", body)
        assert _build(repo)["pages"][0]["status"] == expected

    def test_render_is_deterministic(self, repo):
        manifest = _build(repo)
        assert bem.render(manifest) == bem.render(_build(repo))


class TestFailClosed:
    """Un sorgente ambiguo ferma il produttore: niente default silenziosi."""

    def test_page_without_frontmatter_raises(self, repo):
        _write(repo / "src" / "dataset" / "senza.md", "# Solo corpo\n")
        with pytest.raises(ValueError, match="frontmatter assente"):
            _build(repo)

    def test_page_with_invalid_yaml_raises(self, repo):
        _write(repo / "src" / "dataset" / "rotta.md", "---\ntitle: [non chiuso\n---\n")
        with pytest.raises(ValueError, match="YAML non valido"):
            _build(repo)

    def test_page_without_title_raises(self, repo):
        _write(repo / "src" / "dataset" / "senza-titolo.md", '---\ndescription: "X"\n---\n')
        with pytest.raises(ValueError, match="senza title"):
            _build(repo)

    def test_data_driven_as_string_raises(self, repo):
        _write(repo / "src" / "dataset" / "stringa.md", '---\ntitle: X\ndata_driven: "false"\n---\n')
        with pytest.raises(ValueError, match="data_driven deve essere true o false"):
            _build(repo)

    @pytest.mark.parametrize(
        "themes",
        [
            {"schema_version": 1},
            {"schema_version": 1, "temi": []},
            {"schema_version": 1, "themes": "finanza-pubblica"},
        ],
    )
    def test_themes_without_list_raises(self, repo, themes):
        _write(repo / "catalog" / "themes.json", json.dumps(themes))
        with pytest.raises(ValueError, match="manca l'elenco 'temi'"):
            _build(repo)

    def test_card_without_dataset_raises(self, repo):
        _write(repo / "catalog" / "cards" / "appalti-pubblici" / "vuota.yml", "title: Solo titolo\n")
        with pytest.raises(ValueError, match="non dichiara 'dataset'"):
            _build(repo)

    def test_card_not_a_mapping_raises(self, repo):
        _write(repo / "catalog" / "cards" / "appalti-pubblici" / "lista.yml", "- dataset: anac_bandi_gara\n")
        with pytest.raises(ValueError, match="non è una mappa"):
            _build(repo)


class TestInvariants:
    def test_duplicate_card_dataset_raises(self, repo):
        _write(repo / "catalog" / "cards" / "appalti-pubblici" / "doppione.yml", "dataset: anac_bandi_gara\n")
        with pytest.raises(ValueError, match="due schede per lo stesso dataset"):
            _build(repo)

    def test_theme_without_slug_raises(self, repo):
        _write(
            repo / "catalog" / "themes.json",
            json.dumps({"temi": [{"name": "Senza slug"}]}),
        )
        with pytest.raises(ValueError, match="tema senza slug"):
            _build(repo)

    @pytest.mark.parametrize("folder", ["", "appalti-pubblici/sotto"])
    def test_card_fuori_posto_raises(self, repo, folder):
        """Contata a ogni livello: mai esclusa in silenzio (DE#390)."""
        _write(repo / "catalog" / "cards" / folder / "persa.yml", "dataset: altro_ds\n")
        with pytest.raises(ValueError, match="persa.yml: atteso <registry_source>/persa.yml"):
            _build(repo)

    def test_card_yaml_nel_manifest(self, repo):
        _write(repo / "catalog" / "cards" / "eurostat" / "altra.yaml", "dataset: altro_ds\n")
        manifest = _build(repo)
        assert [card["slug"] for card in manifest["cards"]] == ["altra", "anac-bandi-gara"]
        assert "catalog/cards/eurostat/altra.yaml" in [item["path"] for item in manifest["provenance"]]

    @pytest.mark.parametrize("name", ["anac-bandi-gara.yaml", "Anac-Bandi-Gara.yml"])
    def test_collisione_tra_estensioni_e_maiuscole_raises(self, repo, name):
        _write(repo / "catalog" / "cards" / "eurostat" / name, "dataset: altro_ds\n")
        with pytest.raises(ValueError, match="url_slug già usato da"):
            _build(repo)

    def test_stesso_url_slug_in_due_cartelle_raises(self, repo):
        _write(repo / "catalog" / "cards" / "eurostat" / "anac-bandi-gara.yml", "dataset: altro_ds\n")
        with pytest.raises(ValueError, match="url_slug già usato da appalti-pubblici/anac-bandi-gara.yml"):
            _build(repo)

    def test_nessuna_scheda_raises(self, repo):
        (repo / "catalog" / "cards" / "appalti-pubblici" / "anac-bandi-gara.yml").unlink()
        with pytest.raises(ValueError, match="nessuna scheda trovata"):
            _build(repo)


class TestSchema:
    """Lo schema è parte del contratto: versionato accanto all'artefatto."""

    def test_schema_file_matches_schema_version(self):
        schema = json.loads(bem.SCHEMA_PATH.read_text(encoding="utf-8"))
        assert schema["properties"]["schema_version"]["const"] == bem.SCHEMA_VERSION
        assert set(schema["required"]) == {
            "schema_version",
            "themes",
            "cards",
            "pages",
            "provenance",
        }

    def test_real_manifest_validates(self):
        from jsonschema import Draft202012Validator

        schema = json.loads(bem.SCHEMA_PATH.read_text(encoding="utf-8"))
        errors = list(Draft202012Validator(schema).iter_errors(bem.build_manifest()))
        assert errors == []

    def test_incomplete_manifest_is_rejected(self):
        with pytest.raises(ValueError, match="non conforme allo schema"):
            bem._validate_schema({"schema_version": 1})


class TestCheck:
    def test_check_fails_when_artifact_missing(self, repo, monkeypatch, capsys):
        monkeypatch.setattr(bem, "OUTPUT", repo / "catalog" / "editorial-manifest.json")
        assert bem.main(["--check"]) == 1
        assert "assente" in capsys.readouterr().err

    def test_check_fails_when_artifact_is_stale(self, repo, monkeypatch):
        output = repo / "catalog" / "editorial-manifest.json"
        monkeypatch.setattr(bem, "OUTPUT", output)
        monkeypatch.setattr(bem, "PAGES_DIR", repo / "src" / "dataset")
        monkeypatch.setattr(bem, "CARDS_DIR", repo / "catalog" / "cards")
        monkeypatch.setattr(bem, "THEMES_PATH", repo / "catalog" / "themes.json")
        monkeypatch.setattr(bem, "ROOT", repo)

        assert bem.main([]) == 0
        assert bem.main(["--check"]) == 0

        _write(repo / "src" / "dataset" / "nuova.md", "---\ntitle: Nuova\n---\n")
        assert bem.main(["--check"]) == 1

    def test_artifact_is_written_with_lf(self, repo, monkeypatch):
        output = repo / "catalog" / "editorial-manifest.json"
        monkeypatch.setattr(bem, "OUTPUT", output)
        monkeypatch.setattr(bem, "PAGES_DIR", repo / "src" / "dataset")
        monkeypatch.setattr(bem, "CARDS_DIR", repo / "catalog" / "cards")
        monkeypatch.setattr(bem, "THEMES_PATH", repo / "catalog" / "themes.json")
        monkeypatch.setattr(bem, "ROOT", repo)

        assert bem.main([]) == 0
        # Nessun CRLF: il confronto di `--check` è sui byte, anche su Windows.
        assert b"\r\n" not in output.read_bytes()
        assert bem.main(["--check"]) == 0


class TestRealRepository:
    """Il file committato deve corrispondere ai sorgenti correnti."""

    def test_sorgenti_con_fine_riga_lf_su_ogni_piattaforma(self):
        """Gli sha256 valgono sui byte del checkout: la regola di `.gitattributes`
        deve raggiungere anche le schede nelle cartelle (DE#390)."""
        paths = [item["path"] for item in bem.build_manifest()["provenance"]]
        assert any(path.startswith("catalog/cards/") for path in paths)
        paths += [f"catalog/cards/repo-a/{name}" for name in ("x.yml", "x.yaml", "x.YML")]
        out = subprocess.run(
            ["git", "check-attr", "eol", "--", *paths],
            cwd=bem.ROOT, capture_output=True, text=True, encoding="utf-8", check=True,
        ).stdout.splitlines()
        assert out == [f"{path}: eol: lf" for path in paths]

    def test_artifact_matches_sources(self):
        expected = bem.render(bem.build_manifest())
        assert bem.OUTPUT.read_text(encoding="utf-8") == expected

    def test_covers_every_page_and_card(self):
        manifest = bem.build_manifest()
        pages = {
            path.stem
            for path in bem.PAGES_DIR.glob("*.md")
            if not path.name.startswith("TEMPLATE")
        }
        # Lettura indipendente da `card_files`: ogni YAML, a qualunque livello.
        cards = [path for path in bem.CARDS_DIR.rglob("*") if path.is_file() and path.suffix.lower() in (".yml", ".yaml")]
        assert len(manifest["cards"]) == len(cards) >= 5
        assert {page["slug"] for page in manifest["pages"]} == pages
        assert {card["dataset"] for card in manifest["cards"]} == {
            str(yaml.safe_load(path.read_text(encoding="utf-8"))["dataset"]) for path in cards
        }
