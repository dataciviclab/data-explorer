"""Producer delle schede: campi `*_en` e `warning_codes` (U-05 lotto 3, B2.1).

Contratto additivo: la scheda italiana resta identica; `cards.json` guadagna le
chiavi `*_en` solo se scritte nella scheda e i codici stabili degli avvisi.
Nessuna lettura dei mart: `fetch` di prova.
"""

import textwrap

import pytest
from scripts import build_cards as bc


@pytest.fixture
def entry():
    return {
        "slug": "anac_bandi_gara",
        "url_slug": "anac-bandi-gara",
        "name": "Anac Bandi Gara",
        "description": "descrizione dal catalogo",
        "source": "",
        "source_id": "anac",
        "category": "appalti",
        "stage": "incubating",
        "period": {"start": 2016, "end": 2025},
        "registry_source": "appalti-pubblici",
        "clean_rows": 123,
        "mart_refs": ["m_annuale", "m_top"],
        "location": {"path": "gs://bucket/anac/x.parquet"},
        "columns": [{"name": "anno", "type": "INTEGER"}],
        "theme_name": "Finanza pubblica",
        "theme_name_en": "Public finance",
    }


@pytest.fixture(autouse=True)
def cards_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "CARDS_DIR", tmp_path)
    monkeypatch.setattr(bc, "latest_run", lambda slug: {})
    monkeypatch.setattr(bc, "last_complete_year", lambda: 2024)
    return tmp_path


def _write(cards_dir, text):
    path = cards_dir / "appalti-pubblici" / "anac-bandi-gara.yml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(text), encoding="utf-8")


ROWS = {
    "m_annuale": [{"x": 2022, "y": 10}, {"x": 2023, "y": 12}],
    "m_top": [{"x": 2023, "label": "Ente A", "value": 5}, {"x": 2023, "label": "Ente B", "value": 3}],
}


def _fetch(mart, columns):
    return ROWS.get(mart, [])


SPEC = """\
    dataset: anac_bandi_gara
    title: Bandi di gara
    title_en: "Public tenders"
    description: "Lotti e importi."
    description_en: "Lots and amounts."
    blocks:
      - type: kpi
        measures:
          - mart: m_annuale
            x: anno
            y: n
            label: Lotti
            label_en: "Lots"
      - type: series
        mart: m_annuale
        x: anno
        y: n
        y_label: Lotti
        y_label_en: "Lots"
        title: Lotti per anno
        title_en: "Lots per year"
      - type: ranking
        mart: m_top
        x: anno
        dimension: ente
        dimension_label: Ente
        dimension_label_en: "Authority"
        measure: importo
        measure_label: Importo
        title: Top enti
    notes:
      - "Nota uno."
      - "Nota due."
    notes_en:
      - "Note one."
      - "Note two."
"""


def _italian(spec_text):
    """Stessa scheda senza le righe `*_en` e senza il blocco `notes_en`."""
    out, skip = [], False
    for line in textwrap.dedent(spec_text).splitlines():
        if line.startswith("notes_en:"):
            skip = True
            continue
        if skip and line.startswith("  - "):
            continue
        skip = False
        if "_en:" in line:
            continue
        out.append(line)
    return "\n".join(out) + "\n"


def _strip(node):
    if isinstance(node, dict):
        return {k: _strip(v) for k, v in node.items() if not k.endswith("_en") and k != "warning_codes"}
    if isinstance(node, list):
        return [_strip(v) for v in node]
    return node


def _build(cards_dir, entry, text):
    _write(cards_dir, text)
    specs, errors = bc.load_specs({entry["slug"]: entry})
    assert errors == []
    card = bc.build_card(entry, specs[entry["slug"]], _fetch, fingerprint="f")
    card.pop("generated_at")
    return card


class TestContratto:
    def test_scheda_italiana_identica_senza_i_campi_additivi(self, cards_dir, entry):
        tradotta = _build(cards_dir, entry, SPEC)
        italiana = _build(cards_dir, entry, _italian(SPEC))
        assert _strip(tradotta) == _strip(italiana)
        # Unico `*_en` senza traduzioni nella scheda: il nome inglese del tema dal catalogo.
        assert [k for k in italiana if k.endswith("_en")] == ["theme_name_en"]
        assert italiana["warnings"] == tradotta["warnings"]

    def test_testi_inglesi_emessi_solo_se_scritti(self, cards_dir, entry):
        card = _build(cards_dir, entry, SPEC)
        assert card["name_en"] == "Public tenders"
        assert card["description_en"] == "Lots and amounts."
        assert card["notes_en"] == ["Note one.", "Note two."]
        assert card["theme_name_en"] == "Public finance"
        kpi, series, ranking = card["blocks"]
        assert kpi["items"][0]["label_en"] == "Lots"
        assert series["title_en"] == "Lots per year" and series["y_label_en"] == "Lots"
        assert series["x_label"] == "Anno" and series["x_label_en"] == "Year", "asse X predefinito nelle due lingue"
        assert ranking["dimension_label_en"] == "Authority"
        assert "title_en" not in ranking and "measure_label_en" not in ranking, "nessuna traduzione inventata"

    def test_scheda_senza_traduzioni_solo_asse_x_e_codici(self, cards_dir, entry):
        entry.pop("theme_name_en")
        card = _build(cards_dir, entry, _italian(SPEC))
        found = set()

        def walk(node):
            if isinstance(node, dict):
                for k, v in node.items():
                    if k.endswith("_en"):
                        found.add(k)
                    walk(v)
            elif isinstance(node, list):
                for v in node:
                    walk(v)

        walk(card)
        assert found == {"x_label_en"}
        assert "warning_codes" in card


class TestWarningCodes:
    def test_codici_stabili_e_testi_italiani_invariati(self, cards_dir, entry):
        card = _build(cards_dir, entry, "dataset: anac_bandi_gara\n")
        known = ["missing_description", "missing_source", "missing_license", "missing_title", "no_blocks", "missing_parquet"]
        assert card["warning_codes"] == [c for c in known if c in card["warning_codes"]], "ordine stabile"
        assert set(card["warning_codes"]) == {"missing_source", "missing_license", "missing_title", "no_blocks"}
        assert len(card["warning_codes"]) == len(card["warnings"])
        pairs = dict(zip(card["warning_codes"], card["warnings"]))
        assert pairs["missing_license"] == "Licenza non dichiarata."
        assert pairs["missing_title"] == "Titolo editoriale non dichiarato: uso il nome del catalogo."
        assert pairs["no_blocks"] == "Nessun blocco dichiarato: scheda senza grafici."
        assert pairs["missing_source"] == "Nome della fonte non disponibile (source_id: anac)."

    def test_warnings_compatibile(self, cards_dir, entry):
        card = _build(cards_dir, entry, "dataset: anac_bandi_gara\n")
        assert bc._warnings(card, {"dataset": "anac_bandi_gara"}) == card["warnings"]


class TestDimensionLang:
    """`dimension_lang` dei blocchi ranking (U-05 B2.2, P2): lingua dei valori della dimensione."""

    RANKING = (
        "dataset: anac_bandi_gara\nblocks:\n  - type: ranking\n    mart: m_top\n    x: anno\n"
        "    dimension: ente\n    measure: importo\n"
    )

    def test_assente_nessuna_chiave(self, cards_dir, entry):
        card = _build(cards_dir, entry, self.RANKING)
        assert "dimension_lang" not in card["blocks"][0], "default implicito «it»: cards.json invariato"

    @pytest.mark.parametrize("lang", ["it", "en"])
    def test_valori_validi_emessi(self, cards_dir, entry, lang):
        card = _build(cards_dir, entry, self.RANKING + f"    dimension_lang: {lang}\n")
        ranking = card["blocks"][0]
        assert ranking["dimension_lang"] == lang
        senza = _build(cards_dir, entry, self.RANKING)["blocks"][0]
        assert {k: v for k, v in ranking.items() if k != "dimension_lang"} == senza, "nessun effetto su dati e testi"

    @pytest.mark.parametrize("value", ["fr", "EN", "''", "[en]"])
    def test_valori_non_validi(self, cards_dir, entry, value):
        _write(cards_dir, self.RANKING + f"    dimension_lang: {value}\n")
        _, errors = bc.load_specs({entry["slug"]: entry})
        assert any("`dimension_lang` deve essere uno di ['it', 'en']" in e for e in errors), errors

    def test_solo_nei_ranking(self, cards_dir, entry):
        _write(cards_dir, "dataset: anac_bandi_gara\nblocks:\n  - type: map\n    mart: m_top\n    dimension: d\n    measure: v\n    dimension_lang: en\n")
        _, errors = bc.load_specs({entry["slug"]: entry})
        assert any("campi non ammessi ['dimension_lang']" in e for e in errors), errors


class TestValidazione:
    @pytest.mark.parametrize(
        "text, message",
        [
            ("dataset: anac_bandi_gara\ntitle_en: \"Only English\"\n", "richiede `title`"),
            ("dataset: anac_bandi_gara\ntitle: T\ntitle_en: \"   \"\n", "testo non vuoto"),
            ("dataset: anac_bandi_gara\nnotes:\n  - a\nnotes_en:\n  - one\n  - two\n", "una voce per ogni nota"),
            ("dataset: anac_bandi_gara\nnotes:\n  - a\nnotes_en:\n  - \"  \"\n", "lista di testi non vuoti"),
            ("dataset: anac_bandi_gara\nsource_en: x\n", "campi non ammessi"),
            (
                "dataset: anac_bandi_gara\nblocks:\n  - type: ranking\n    mart: m_top\n    dimension: e\n    measure: v\n    title_en: \"T\"\n",
                "richiede `title`",
            ),
            (
                "dataset: anac_bandi_gara\nblocks:\n  - type: ranking\n    mart: m_top\n    dimension: e\n    measure: v\n    source_en: \"x\"\n",
                "campi non ammessi",
            ),
            (
                "dataset: anac_bandi_gara\nblocks:\n  - type: kpi\n    measures:\n      - mart: m_annuale\n        x: anno\n        y: n\n        label_en: \"L\"\n",
                "richiede `label`",
            ),
        ],
    )
    def test_en_non_conformi(self, cards_dir, entry, text, message):
        _write(cards_dir, text)
        _, errors = bc.load_specs({entry["slug"]: entry})
        assert any(message in e for e in errors), errors

    def test_schede_reali_valide(self, monkeypatch):
        from pathlib import Path

        monkeypatch.setattr(bc, "CARDS_DIR", Path(bc.__file__).resolve().parents[1] / "catalog" / "cards")
        root = Path(bc.__file__).resolve().parents[1]
        # Voci minime di catalogo per ogni scheda reale: slug, url_slug e mart dichiarati nelle schede.
        import yaml

        catalog = {}
        paths = bc.card_files(root / "catalog" / "cards")
        assert len(paths) >= 5
        for path in paths:
            spec = yaml.safe_load(path.read_text(encoding="utf-8"))
            marts = {b.get("mart") for b in spec.get("blocks", [])} | {
                m.get("mart") for b in spec.get("blocks", []) for m in b.get("measures", []) or []
            }
            catalog[spec["dataset"]] = {"slug": spec["dataset"], "url_slug": path.stem, "mart_refs": sorted(m for m in marts if m)}
        specs, errors = bc.load_specs(catalog)
        # Ogni scheda reale è valida, quante che siano: nessun conteggio fisso.
        assert errors == []
        assert len(specs) == len(catalog)
