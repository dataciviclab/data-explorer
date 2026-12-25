"""Contratto dei campi ``*_en`` (U-05 lotto 3, D-G; residuo di DE#338).

Le traduzioni inglesi sono opzionali e additive: con fonti senza ``*_en`` il
manifest, il catalogo, i temi e i progetti restano identici; con ``*_en``
compaiono solo le chiavi tradotte. Un ``*_en`` vuoto, senza il campo italiano o
non previsto dal contratto ferma il build.
"""

from __future__ import annotations

import json

import pytest
from jsonschema import Draft202012Validator

from scripts import build_editorial_manifest as bem
import src.data._registry as reg
from src.data._projects import build_projects, parse_overrides

SCHEMA = json.loads(bem.SCHEMA_PATH.read_text(encoding="utf-8"))
VALIDATOR = Draft202012Validator(SCHEMA)


def _manifest(theme=None, card=None, page=None):
    return {
        "schema_version": 1,
        "themes": [{"slug": "sanita", "name": "Sanità", "categories": ["sanita"], **(theme or {})}],
        "cards": [{"slug": "x", "dataset": "x_ds", "title": "Titolo", "description": "Descrizione", **(card or {})}],
        "pages": [{"slug": "p", "url_slug": "p", "title": "Pagina", "datasets": ["p"], "status": "active", "data_driven": False, **(page or {})}],
        "provenance": [],
    }


def _errors(manifest):
    return [e.message for e in VALIDATOR.iter_errors(manifest)]


class TestSchema:
    def test_manifest_senza_en_valido(self):
        assert _errors(_manifest()) == []

    def test_en_dichiarati_validi(self):
        manifest = _manifest(
            theme={"description": "Spesa", "intro": "Testo", "name_en": "Health", "description_en": "Spending", "intro_en": "Text"},
            card={"title_en": "Title", "description_en": "Description"},
        )
        assert _errors(manifest) == []

    @pytest.mark.parametrize(
        "theme, card",
        [
            ({"name_en": ""}, None),  # vuoto
            ({"name_en": "  \t"}, None),  # solo spazi (L3-F07)
            ({"intro": " ", "intro_en": "Text"}, None),  # italiano solo spazi
            ({"description_en": "Spending"}, None),  # manca l'italiano
            ({"description": "", "description_en": "Spending"}, None),  # italiano vuoto
            ({"icon_en": "x"}, None),  # campo non previsto dal contratto
            (None, {"title_en": ""}),
            (None, {"description_en": "\n "}),
            (None, {"description": "", "description_en": "Text"}),
            (None, {"source_en": "ANAC"}),
        ],
    )
    def test_en_non_conformi_rifiutati(self, theme, card):
        assert _errors(_manifest(theme=theme, card=card))

    def test_pagine_dataset_senza_en(self):
        # Le dashboard sono fuori dal perimetro EN (D-G).
        assert _errors(_manifest(page={"title_en": "Page"}))


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


@pytest.fixture
def repo(tmp_path):
    _write(tmp_path / "src" / "dataset" / "demo.md", '---\ntitle: "Demo"\ndataset_slug: demo\n---\n')
    _write(tmp_path / "catalog" / "cards" / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "Scheda"\ndescription: "Descrizione"\n')
    themes = {"schema_version": 1, "temi": [{"slug": "sanita", "name": "Sanità", "categories": ["sanita"], "intro": "Testo"}]}
    _write(tmp_path / "catalog" / "themes.json", json.dumps(themes, ensure_ascii=False))
    return tmp_path


def _build(root):
    return bem.build_manifest(
        pages_dir=root / "src" / "dataset",
        cards_dir=root / "catalog" / "cards",
        themes_path=root / "catalog" / "themes.json",
        root=root,
    )


class TestBuilder:
    def test_senza_en_nessuna_chiave_nuova(self, repo):
        manifest = _build(repo)
        assert set(manifest["cards"][0]) == {"slug", "dataset", "title", "description", "source"}
        assert not any(key.endswith("_en") for key in manifest["themes"][0])

    def test_en_della_scheda_e_del_tema_nel_manifest(self, repo):
        _write(repo / "catalog" / "cards" / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "Scheda"\ntitle_en: "Card"\ndescription: "Descrizione"\n')
        themes = json.loads((repo / "catalog" / "themes.json").read_text(encoding="utf-8"))
        themes["temi"][0].update({"name_en": "Health", "intro_en": "Text"})
        _write(repo / "catalog" / "themes.json", json.dumps(themes, ensure_ascii=False))
        manifest = _build(repo)
        assert manifest["cards"][0]["title_en"] == "Card"
        assert "description_en" not in manifest["cards"][0]
        assert manifest["themes"][0]["name_en"] == "Health"
        assert manifest["themes"][0]["intro_en"] == "Text"

    def test_en_vuoto_ferma_il_build(self, repo):
        _write(repo / "catalog" / "cards" / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "Scheda"\ntitle_en: ""\n')
        with pytest.raises(Exception):
            _build(repo)

    def test_en_senza_italiano_ferma_il_build(self, repo):
        themes = json.loads((repo / "catalog" / "themes.json").read_text(encoding="utf-8"))
        themes["temi"][0]["description_en"] = "Spending"
        _write(repo / "catalog" / "themes.json", json.dumps(themes, ensure_ascii=False))
        with pytest.raises(Exception):
            _build(repo)


REGISTRY = {
    "datasets": [
        {"slug": "scheda_ds", "name": "scheda_ds", "description": "Da ACB", "category": "sanita", "stage": "published"},
        {"slug": "altro_ds", "name": "altro_ds", "description": "", "category": "nessuna", "stage": "clean"},
    ],
    "signals_by_id": {},
}


@pytest.fixture
def catalog_sources(tmp_path, monkeypatch):
    cards = tmp_path / "cards"
    _write(cards / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "Scheda"\ndescription: "Descrizione"\n')
    themes = {"schema_version": 1, "temi": [{"slug": "sanita", "name": "Sanità", "categories": ["sanita"], "intro": "Testo"}]}
    _write(tmp_path / "themes.json", json.dumps(themes, ensure_ascii=False))
    monkeypatch.setattr(reg, "CARDS_DIR", str(cards))
    monkeypatch.setattr(reg, "THEMES_CONFIG_PATH", str(tmp_path / "themes.json"))
    monkeypatch.setattr(reg, "PAGES_DIR", str(tmp_path / "pagine"))
    return tmp_path


class TestCatalogo:
    def test_senza_en_catalogo_e_temi_senza_chiavi_nuove(self, catalog_sources):
        catalog = reg.build_catalog(REGISTRY)
        for ds in catalog["datasets"]:
            assert not [key for key in ds if key.endswith("_en")]
        for theme in reg.build_themes(REGISTRY, page_exists=lambda _slug: False):
            assert not [key for key in theme if key.endswith("_en")]

    def test_en_della_scheda_e_del_tema_nel_catalogo(self, catalog_sources):
        _write(
            catalog_sources / "cards" / "repo-a" / "scheda.yml",
            'dataset: scheda_ds\ntitle: "Scheda"\ntitle_en: "Card"\ndescription: "Descrizione"\ndescription_en: \'Description\'\n',
        )
        themes = json.loads((catalog_sources / "themes.json").read_text(encoding="utf-8"))
        themes["temi"][0].update({"name_en": "Health", "intro_en": "Text"})
        _write(catalog_sources / "themes.json", json.dumps(themes, ensure_ascii=False))
        by_slug = {ds["slug"]: ds for ds in reg.build_catalog(REGISTRY)["datasets"]}
        assert by_slug["scheda_ds"]["name"] == "Scheda", "l'italiano non cambia"
        assert by_slug["scheda_ds"]["name_en"] == "Card"
        assert by_slug["scheda_ds"]["description_en"] == "Description"
        assert by_slug["scheda_ds"]["theme_name_en"] == "Health"
        assert "name_en" not in by_slug["altro_ds"], "nessuna traduzione inventata"
        theme = reg.build_themes(REGISTRY, page_exists=lambda _slug: False)[0]
        assert theme["name_en"] == "Health" and theme["intro_en"] == "Text"
        assert "description_en" not in theme

    def test_published_invariato_con_en(self, catalog_sources):
        before = [(d["slug"], d["published"], d["page_url"]) for d in reg.build_catalog(REGISTRY)["datasets"]]
        _write(catalog_sources / "cards" / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "Scheda"\ntitle_en: "Card"\n')
        after = [(d["slug"], d["published"], d["page_url"]) for d in reg.build_catalog(REGISTRY)["datasets"]]
        assert before == after


class TestRegolaUnica:
    """L3-F07: stesso rifiuto di `*_en` vuoti o di soli spazi in schema, catalogo e progetti."""

    @pytest.mark.parametrize("value", ["", "   ", "\t\n"])
    def test_scheda_en_vuota_rifiutata_dal_catalogo(self, catalog_sources, value):
        _write(catalog_sources / "cards" / "repo-a" / "scheda.yml", f'dataset: scheda_ds\ntitle: "Scheda"\ntitle_en: {json.dumps(value)}\n')
        with pytest.raises(ValueError, match="title_en"):
            reg.build_catalog(REGISTRY)

    @pytest.mark.parametrize("value", ["", "   "])
    def test_tema_en_vuoto_rifiutato(self, catalog_sources, value):
        themes = json.loads((catalog_sources / "themes.json").read_text(encoding="utf-8"))
        themes["temi"][0]["name_en"] = value
        _write(catalog_sources / "themes.json", json.dumps(themes, ensure_ascii=False))
        with pytest.raises(ValueError, match="name_en"):
            reg.build_themes(REGISTRY, page_exists=lambda _slug: False)
        with pytest.raises(ValueError, match="name_en"):
            reg.build_catalog(REGISTRY)

    def test_progetto_en_solo_spazi_rifiutato(self):
        with pytest.raises(ValueError, match="name_en"):
            parse_overrides('repo: x\nname: "Nome"\nname_en: "   "\n')


TRICKY_CARDS = {
    "apostrofi": "dataset: a_ds\ntitle: 'L''Italia dei dati'\ndescription: Dati dell'Italia, senza virgolette\ntitle_en: \"Italy's data\"\n",
    "virgolette": 'dataset: b_ds\ntitle: "Bandi \\"ANAC\\" e lotti"\ndescription: "Lotti: importi e procedure"\ndescription_en: \'Lots: "amounts" and procedures\'\n',
    "unicode": "dataset: c_ds\ntitle: \"Sanità — spesa “farmaceutica” €\"\ndescription: Città, perché, ±5 %\ntitle_en: \"Health — “pharma” spending €\"\n",
    "multilinea": "dataset: d_ds\ntitle: Titolo\ndescription: >-\n  Prima riga\n  seconda riga\ndescription_en: |-\n  First line\n  second line\nblocks:\n  - type: kpi\n    title: Annidato, non è il titolo\n",
}


class TestCoerenzaParser:
    """L3-F08: il catalogo (`_registry.local_cards`) legge le schede come il manifest."""

    def test_stessi_testi_nel_manifest_e_nel_catalogo(self, repo, monkeypatch):
        for name, text in TRICKY_CARDS.items():
            _write(repo / "catalog" / "cards" / "repo-a" / f"{name}.yml", text)
        manifest = {card["dataset"]: card for card in _build(repo)["cards"]}
        monkeypatch.setattr(reg, "CARDS_DIR", str(repo / "catalog" / "cards"))
        catalog_cards = reg.local_cards()
        for slug in ("a_ds", "b_ds", "c_ds", "d_ds"):
            for key in ("title", "description", "title_en", "description_en"):
                assert catalog_cards[slug].get(key, "") == manifest[slug].get(key, ""), (slug, key)
        assert catalog_cards["a_ds"]["title"] == "L'Italia dei dati"
        assert catalog_cards["b_ds"]["title"] == 'Bandi "ANAC" e lotti'
        assert catalog_cards["b_ds"]["description_en"] == 'Lots: "amounts" and procedures'
        assert catalog_cards["c_ds"]["title"] == "Sanità — spesa “farmaceutica” €"
        assert catalog_cards["d_ds"]["description"] == "Prima riga seconda riga"
        assert catalog_cards["d_ds"]["description_en"] == "First line\nsecond line"
        assert catalog_cards["d_ds"]["title"] == "Titolo", "il titolo annidato nei blocchi non conta"

    @pytest.mark.parametrize(
        ("rel", "message"),
        [
            ("piatta.yml", "piatta.yml: atteso <registry_source>/piatta.yml"),
            ("repo-a/sotto/bassa.yaml", "bassa.yaml: atteso <registry_source>/bassa.yaml"),
            ("repo-b/scheda.yml", "url_slug già usato da repo-a/scheda.yml"),
            ("repo-b/scheda.yaml", "url_slug già usato da"),
            ("repo-b/Scheda.yml", "url_slug già usato da"),
        ],
    )
    def test_file_fuori_posto_o_doppio_ferma_catalogo_e_temi(self, catalog_sources, rel, message):
        """DE#390: catalogo e temi leggono da `card_files`, senza scorciatoie."""
        _write(catalog_sources / "cards" / rel, "dataset: altro_ds\n")
        for read in (reg.local_cards, lambda: reg.build_catalog(REGISTRY), lambda: reg.build_themes(REGISTRY)):
            with pytest.raises(ValueError, match=message):
                read()

    def test_scheda_yaml_letta_dal_catalogo(self, catalog_sources):
        _write(catalog_sources / "cards" / "repo-b" / "altra.yaml", 'dataset: altro_ds\ntitle: "Altra"\n')
        assert reg.local_cards()["altro_ds"]["title"] == "Altra"

    def test_yaml_non_valido_ferma_il_catalogo(self, catalog_sources):
        _write(catalog_sources / "cards" / "repo-a" / "scheda.yml", 'dataset: scheda_ds\ntitle: "non chiuso\n')
        with pytest.raises(ValueError, match="YAML non valido"):
            reg.local_cards()


class TestCompatibilitaSchemaV1:
    """L3-F09: la restrizione sui `*_en` sconosciuti non invalida nessun manifest pubblicato."""

    def test_manifest_versionato_valido_con_soli_en_dichiarati(self):
        published = json.loads(bem.OUTPUT.read_text(encoding="utf-8"))
        assert _errors(published) == []
        assert published["schema_version"] == 1

        def keys(node):
            if isinstance(node, dict):
                for key, value in node.items():
                    yield key
                    yield from keys(value)
            elif isinstance(node, list):
                for value in node:
                    yield from keys(value)

        # Solo i `*_en` dichiarati dal contratto (prima di U-05 nessuno).
        assert {key for key in keys(published) if key.endswith("_en")} <= {"name_en", "description_en", "intro_en", "title_en"}

    def test_chiavi_non_dichiarate_senza_en_restano_ammesse(self):
        assert _errors(_manifest(theme={"colore": "verde"}, card={"note": "x"}, page={"extra": 1})) == []


class TestProgetti:
    def test_override_con_en_ammesso(self):
        data = parse_overrides('repo: x\nname: "Nome"\nname_en: "Name"\n')
        assert data["name_en"] == "Name"

    @pytest.mark.parametrize(
        "text",
        [
            'repo: x\nname_en: "Name"\n',  # manca l'italiano
            'repo: x\nname: "Nome"\nname_en: ""\n',  # vuoto
            'repo: x\ndescription: "D"\ndescription_en: 3\n',  # non testo
            'repo: x\nname: "Nome"\nsite_en: "x"\n',  # campo non previsto
        ],
    )
    def test_override_en_non_conformi(self, text):
        with pytest.raises(ValueError):
            parse_overrides(text)

    def test_progetti_con_e_senza_en(self):
        registry = {
            "repos": {"repo-dati": {"role": "dati", "name": "repo-dati"}},
            "by_repo": {"repo-dati": []},
            "datasets": [],
        }
        plain = build_projects(registry, overrides={"repo-dati": {"name": "Nome"}})[0]
        assert not [key for key in plain if key.endswith("_en")]
        translated = build_projects(registry, overrides={"repo-dati": {"name": "Nome", "name_en": "Name"}})[0]
        assert translated["name"] == "Nome" and translated["name_en"] == "Name"
        assert {k: v for k, v in translated.items() if k != "name_en"} == plain


class TestFontiReali:
    """Le traduzioni approvate (G3) rispettano il contratto nelle fonti del repository."""

    def test_override_dei_progetti_validi_e_tradotti(self):
        from src.data._projects import load_overrides

        overrides = load_overrides(str(bem.ROOT / "catalog" / "projects"))
        # Ogni campo editoriale scritto nell'override ha la sua traduzione. Dal
        # blocco 3 (P6) un override può non rinominare il progetto: `eurostat`
        # dichiara solo la descrizione, già inglese nel registry, e il nome
        # resta lo slug (identificatore, P3).
        assert overrides
        for repo, override in overrides.items():
            written = [f for f in ("name", "hook", "description") if f in override]
            assert written, repo
            assert all(str(override.get(f"{f}_en", "")).strip() for f in written), repo

    def test_schede_e_temi_letti_dal_catalogo(self, monkeypatch):
        monkeypatch.setattr(reg, "CARDS_DIR", str(bem.ROOT / "catalog" / "cards"))
        monkeypatch.setattr(reg, "THEMES_CONFIG_PATH", str(bem.ROOT / "catalog" / "themes.json"))
        cards = reg.local_cards()
        assert all(card.get("title_en") for card in cards.values())
        # `description_en` solo dove esiste la descrizione italiana.
        assert all(("description_en" in card) == bool(card["description"]) for card in cards.values())
        for theme in reg.load_themes_config():
            assert reg.en_fields(theme, reg.THEME_EN_FIELDS, theme["slug"]).keys() == {"name_en", "description_en", "intro_en"}

    def test_produttore_delle_schede_accetta_gli_en(self):
        # Senza questa voce `build_cards.py` (job dati) rifiuterebbe le schede tradotte.
        import yaml as _yaml
        from scripts import build_cards as bc

        assert {"title_en", "description_en"} <= bc.ALLOWED_KEYS
        paths = reg.card_files(bem.ROOT / "catalog" / "cards")
        assert len(paths) >= 5
        for path in paths:
            spec = _yaml.safe_load(path.read_text(encoding="utf-8"))
            assert not set(spec) - bc.ALLOWED_KEYS, path.name
