"""Test per scripts/build_editorial_manifest.py — contratto editoriale DE → ACB.

Copre senza rete: forma del manifest, risoluzione dello stato, fallback del
dataset, determinismo, invarianti di unicità e copertura dei file reali.
"""

import json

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
    _write(tmp_path / "catalog" / "cards" / "anac-bandi-gara.yml", CARD)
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
            "catalog/cards/anac-bandi-gara.yml",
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
        _write(repo / "catalog" / "cards" / "vuota.yml", "title: Solo titolo\n")
        with pytest.raises(ValueError, match="non dichiara 'dataset'"):
            _build(repo)

    def test_card_not_a_mapping_raises(self, repo):
        _write(repo / "catalog" / "cards" / "lista.yml", "- dataset: anac_bandi_gara\n")
        with pytest.raises(ValueError, match="non è una mappa"):
            _build(repo)


class TestInvariants:
    def test_duplicate_card_dataset_raises(self, repo):
        _write(repo / "catalog" / "cards" / "doppione.yml", "dataset: anac_bandi_gara\n")
        with pytest.raises(ValueError, match="due schede per lo stesso dataset"):
            _build(repo)

    def test_theme_without_slug_raises(self, repo):
        _write(
            repo / "catalog" / "themes.json",
            json.dumps({"temi": [{"name": "Senza slug"}]}),
        )
        with pytest.raises(ValueError, match="tema senza slug"):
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
        cards = {path.stem for path in bem.CARDS_DIR.glob("*.yml")}
        assert {page["slug"] for page in manifest["pages"]} == pages
        assert {card["dataset"] for card in manifest["cards"]} == {
            str(yaml.safe_load((bem.CARDS_DIR / f"{slug}.yml").read_text(encoding="utf-8"))["dataset"])
            for slug in cards
        }
