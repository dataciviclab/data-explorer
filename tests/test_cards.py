"""Test per scripts/build_cards.py — contratto delle schede editoriali.

Copre senza rete: validazione dei file `catalog/cards/*/*.yml`, merge
catalogo/override, blocchi (kpi/series/ranking). Le query ai mart sono
verificate dal dry-run/CI, non qui.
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
        "mart_refs": ["anac_bandi_gara__mart_annuale", "anac_bandi_gara__mart_top_stazioni"],
        "location": {"path": "gs://bucket/anac/x.parquet"},
        "columns": [{"name": "anno", "type": "INTEGER"}],
    }


@pytest.fixture
def catalog(entry):
    return {entry["slug"]: entry}


@pytest.fixture(autouse=True)
def cards_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "CARDS_DIR", tmp_path)
    return tmp_path


def _write(cards_dir, name, text, folder="appalti-pubblici"):
    path = cards_dir / folder / f"{name}.yml" if folder else cards_dir / f"{name}.yml"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(text), encoding="utf-8")


def _fetch(data):
    def fetch(mart, columns):
        return data.get(mart, [])

    return fetch


class TestLoadSpecs:
    def test_minimo_valido(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", "dataset: anac_bandi_gara\n")
        specs, errors = bc.load_specs(catalog)
        assert errors == []
        assert specs["anac_bandi_gara"]["dataset"] == "anac_bandi_gara"

    def test_dataset_sconosciuto(self, cards_dir, catalog):
        _write(cards_dir, "x", "dataset: non_esiste\n")
        _, errors = bc.load_specs(catalog)
        assert any("assente dal catalogo" in e for e in errors)

    def test_campo_del_catalogo_vietato(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", "dataset: anac_bandi_gara\nperiod: 2020\n")
        _, errors = bc.load_specs(catalog)
        assert any("appartengono al catalogo" in e for e in errors)

    def test_campo_non_ammesso(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", "dataset: anac_bandi_gara\ntitolo: typo\n")
        _, errors = bc.load_specs(catalog)
        assert any("non ammessi" in e for e in errors)

    def test_mart_fuori_dai_refs(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            view:
              mart: altro__mart
              x: anno
              y: n
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("non tra i mart_refs" in e for e in errors)

    def test_nome_file_deve_essere_url_slug(self, cards_dir, catalog):
        _write(cards_dir, "sbagliato", "dataset: anac_bandi_gara\n")
        _, errors = bc.load_specs(catalog)
        assert any("nome file" in e for e in errors)

    def test_dataset_duplicato(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", "dataset: anac_bandi_gara\n")
        _write(cards_dir, "duplicato", "dataset: anac_bandi_gara\n")
        _, errors = bc.load_specs(catalog)
        assert any("già dichiarato" in e for e in errors)

    def test_view_incompleta(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            "dataset: anac_bandi_gara\nview:\n  mart: anac_bandi_gara__mart_annuale\n",
        )
        _, errors = bc.load_specs(catalog)
        assert any("view manca" in e for e in errors)

    def test_view_e_blocks_insieme(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            view:
              mart: anac_bandi_gara__mart_annuale
              x: anno
              y: n_lotti
            blocks:
              - type: series
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: n_lotti
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("usa 'blocks' oppure 'view'" in e for e in errors)

    def test_blocco_sconosciuto(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: mappa
                mart: anac_bandi_gara__mart_annuale
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("tipo blocco non supportato" in e for e in errors)

    def test_blocco_incompleto(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: ranking
                mart: anac_bandi_gara__mart_top_stazioni
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("blocco ranking manca" in e for e in errors)

    def test_kpi_senza_measures(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: kpi
                measures: []
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("richiede 'measures'" in e for e in errors)


class TestBuildCard:
    def test_override_editoriali_vincono(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        spec = {
            "dataset": entry["slug"],
            "title": "Titolo editoriale",
            "description": "descrizione editoriale",
            "source": "Fonte leggibile",
            "license": "CC-BY",
        }
        card = bc.build_card(entry, spec, _fetch({}))
        assert card["name"] == "Titolo editoriale"
        assert card["description"] == "descrizione editoriale"
        assert card["source"] == "Fonte leggibile"
        assert card["license"] == "CC-BY"
        assert card["rows_clean"] == 123  # dal catalogo

    def test_default_dal_catalogo(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        card = bc.build_card(entry, {"dataset": entry["slug"]}, _fetch({}))
        assert card["name"] == "Anac Bandi Gara"
        assert card["description"] == "descrizione dal catalogo"

    def test_senza_blocchi(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        card = bc.build_card(entry, {"dataset": entry["slug"]}, _fetch({}))
        assert card["blocks"] == []
        assert any("Nessun blocco dichiarato" in w for w in card["warnings"])

    def test_vista_legacy_diventa_kpi_e_series(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "view": {
                "mart": "anac_bandi_gara__mart_annuale",
                "x": "anno",
                "y": "n_lotti",
                "y_label": "Lotti",
                "y_format": "num",
                "y2": "importo_totale",
            },
        }
        rows = {"anac_bandi_gara__mart_annuale": [{"x": 2024, "y": 10}, {"x": 2025, "y": 20}]}
        card = bc.build_card(entry, spec, _fetch(rows))
        assert [block["type"] for block in card["blocks"]] == ["kpi", "series"]
        kpi = card["blocks"][0]
        # Contratto: la KPI porta la serie e un flag `delta`; la card della
        # variazione la calcola il render sull'anno scelto, non il build.
        voce = kpi["items"][0]
        assert (voce["label"], voce["value"], voce["format"]) == ("Lotti", 20, "num")
        assert voce["delta"] is True
        assert [punto["x"] for punto in voce["series"]] == [2024, 2025]
        # `view` legacy ha due misure (y e y2): due card, non tre
        assert [i["label"] for i in kpi["items"]] == ["Lotti", "importo_totale"]
        assert [p["x"] for p in card["blocks"][1]["data"]] == [2024, 2025]

    def test_blocchi_espliciti(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "series",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "y": "n_lotti",
                    "title": "Serie",
                },
                {
                    "type": "ranking",
                    "mart": "anac_bandi_gara__mart_top_stazioni",
                    "x": "anno",
                    "dimension": "denominazione",
                    "measure": "importo",
                    "top": 2,
                    "title": "Top",
                },
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [{"x": 2024, "y": 1}, {"x": 2025, "y": 2}],
            "anac_bandi_gara__mart_top_stazioni": [
                {"x": 2024, "label": "vecchia", "value": 99},
                {"x": 2025, "label": "a", "value": 10},
                {"x": 2025, "label": "b", "value": 30},
                {"x": 2025, "label": "c", "value": 20},
            ],
        }
        card = bc.build_card(entry, spec, _fetch(rows))
        ranking = card["blocks"][1]
        assert ranking["year"] == 2025
        # Il ranking conserva il top N **per anno** (serve al selettore anno):
        # 2024 ha una sola riga, 2025 le due migliori.
        assert [(row["year"], row["label"]) for row in ranking["data"]] == [
            (2024, "vecchia"),
            (2025, "b"),
            (2025, "c"),
        ]
        assert card["marts"] == [
            "anac_bandi_gara__mart_annuale",
            "anac_bandi_gara__mart_top_stazioni",
        ]


class TestRankingAnno:
    """Bug trovati in review su #320, riprodotti prima di correggerli."""

    def _spec(self):
        return {
            "dataset": "anac_bandi_gara",
            "blocks": [
                {
                    "type": "ranking",
                    "mart": "anac_bandi_gara__mart_top_stazioni",
                    "x": "anno",
                    "dimension": "denominazione",
                    "measure": "importo",
                    "top": 10,
                }
            ],
        }

    def test_anno_incompleto_escluso_come_in_serie_e_kpi(self, entry, monkeypatch):
        # 2026 è l'anno in corso: partizione parziale. Serie e KPI lo escludono
        # con `_points`, la classifica no — e finiva in `data` e nel selettore.
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_top_stazioni": [
                {"x": 2025, "label": "completo", "value": 9},
                {"x": 2026, "label": "parziale", "value": 99},
            ]
        }
        card = bc.build_card(entry, self._spec(), _fetch(rows))
        ranking = card["blocks"][0]
        assert ranking["year"] == 2025
        assert [row["label"] for row in ranking["data"]] == ["completo"]

    def test_riga_senza_anno_scartata_non_esplode(self, entry, monkeypatch, capsys):
        # `per_anno.setdefault(row["year"], …)` faceva KeyError e portava giù
        # l'intera scheda: una riga senza anno non deve rompere il build.
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_top_stazioni": [
                {"x": 2025, "label": "ok", "value": 9},
                {"x": None, "label": "senza anno", "value": 5},
            ]
        }
        card = bc.build_card(entry, self._spec(), _fetch(rows))
        ranking = card["blocks"][0]
        assert [(row["year"], row["label"]) for row in ranking["data"]] == [(2025, "ok")]
        # Scartata sì, ma non in silenzio.
        assert "1 righe senza anno" in capsys.readouterr().err


class TestCartelle:
    """`catalog/cards/<registry_source>/<url_slug>.yml` (DE#390)."""

    CARD = "dataset: anac_bandi_gara\n"

    @pytest.mark.parametrize("folder", ["", "appalti-pubblici/sotto"])
    def test_file_fuori_posto_errore(self, cards_dir, catalog, folder):
        _write(cards_dir, "anac-bandi-gara", self.CARD, folder)
        specs, errors = bc.load_specs(catalog)
        assert specs == {}
        assert any("atteso <registry_source>/anac-bandi-gara.yml" in e for e in errors)

    @staticmethod
    def _file(cards_dir, rel, text=CARD):
        path = cards_dir / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")

    @pytest.mark.parametrize("ext", ["yaml", "YML", "Yaml"])
    def test_estensioni_equivalenti(self, cards_dir, catalog, entry, ext):
        self._file(cards_dir, f"appalti-pubblici/anac-bandi-gara.{ext}")
        specs, errors = bc.load_specs(catalog)
        assert errors == []
        assert set(specs) == {"anac_bandi_gara"}
        assert bc._spec_text(entry) == self.CARD

    @pytest.mark.parametrize(
        "other",
        ["appalti-pubblici/anac-bandi-gara.yaml", "eurostat/anac-bandi-gara.yaml", "eurostat/Anac-Bandi-Gara.yml"],
    )
    def test_collisione_tra_estensioni_e_maiuscole(self, cards_dir, catalog, other):
        self._file(cards_dir, "appalti-pubblici/anac-bandi-gara.yml")
        self._file(cards_dir, other, "dataset: altro_ds\n")
        specs, errors = bc.load_specs(catalog)
        assert specs == {}
        assert any("url_slug già usato da" in e for e in errors)

    def test_nome_con_maiuscole_diverse_dallo_url_slug_errore(self, cards_dir, catalog):
        """Il contratto resta esatto: il nome del file è lo `url_slug`."""
        self._file(cards_dir, "appalti-pubblici/Anac-Bandi-Gara.yml")
        _, errors = bc.load_specs(catalog)
        assert any("il nome file dovrebbe essere anac-bandi-gara.yml" in e for e in errors)

    def test_new_non_sovrascrive_un_nome_con_maiuscole_diverse(self, cards_dir, entry):
        self._file(cards_dir, "appalti-pubblici/Anac-Bandi-Gara.yaml")
        assert bc.new_stub([entry], "anac-bandi-gara") == 1
        assert len([p for p in cards_dir.rglob("*") if p.is_file()]) == 1

    def test_una_cartella_con_nome_yml_non_e_una_scheda(self, cards_dir):
        (cards_dir / "appalti-pubblici" / "vecchie.yml").mkdir(parents=True)
        self._file(cards_dir, "appalti-pubblici/anac-bandi-gara.yml")
        assert [path.name for path in bc.card_files(cards_dir)] == ["anac-bandi-gara.yml"]

    def test_ordine_per_nome_file_non_per_cartella(self, cards_dir):
        _write(cards_dir, "b-ds", self.CARD, "a-repo")
        _write(cards_dir, "a-ds", self.CARD, "z-repo")
        assert [path.stem for path in bc.card_files(cards_dir)] == ["a-ds", "b-ds"]

    def test_stesso_url_slug_in_due_cartelle_errore(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", self.CARD)
        _write(cards_dir, "anac-bandi-gara", self.CARD, "eurostat")
        _, errors = bc.load_specs(catalog)
        assert any("url_slug già usato da appalti-pubblici/anac-bandi-gara.yml" in e for e in errors)

    def test_cartella_diversa_dal_registry_source(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", self.CARD, "eurostat")
        specs, errors = bc.load_specs(catalog)
        assert errors == []
        (message,) = bc.misplaced_cards(specs, catalog)
        assert "eurostat/anac-bandi-gara.yml" in message
        assert "va in appalti-pubblici/anac-bandi-gara.yml" in message

    def test_cartella_giusta_nessun_avviso(self, cards_dir, catalog):
        _write(cards_dir, "anac-bandi-gara", self.CARD)
        specs, _ = bc.load_specs(catalog)
        assert bc.misplaced_cards(specs, catalog) == []

    @pytest.mark.parametrize(
        ("argv", "actions", "code", "prefix"),
        [
            ([], "true", 0, "::warning::"),
            (["--strict-folders"], "true", 1, "::error::"),
            ([], "", 0, "! "),
            (["--strict-folders"], "", 1, "! "),
        ],
    )
    def test_errore_solo_con_strict_folders(self, cards_dir, entry, monkeypatch, capsys, argv, actions, code, prefix):
        _write(cards_dir, "anac-bandi-gara", self.CARD, "eurostat")
        monkeypatch.setenv("DCL_CLIENT_NAME", "dcl-test/1")
        monkeypatch.setenv("GITHUB_ACTIONS", actions)
        monkeypatch.setattr(bc, "_catalog", lambda: ([entry], {entry["slug"]: entry}))
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "load_cards", lambda path=None: {})
        assert bc.main([*argv, "--dry-run"]) == code
        assert f"{prefix}eurostat/anac-bandi-gara.yml" in capsys.readouterr().err

    def test_il_testo_resta_nel_fingerprint_anche_fuori_cartella(self, cards_dir, entry):
        _write(cards_dir, "anac-bandi-gara", self.CARD, "eurostat")
        assert bc._spec_text(entry) == self.CARD

    def test_scheda_assente_non_diventa_testo_vuoto(self, cards_dir, entry):
        with pytest.raises(FileNotFoundError):
            bc._spec_text(entry)

    def test_il_percorso_non_cambia_il_fingerprint(self, cards_dir, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        _write(cards_dir, "anac-bandi-gara", self.CARD)
        assert bc.card_fingerprint(entry, bc._spec_text(entry)) == bc.card_fingerprint(entry, self.CARD)

    def test_new_crea_nella_cartella_del_registry_source(self, cards_dir, entry):
        assert bc.new_stub([entry], "anac_bandi_gara") == 0
        assert [p.relative_to(cards_dir).as_posix() for p in cards_dir.rglob("*.yml")] == [
            "appalti-pubblici/anac-bandi-gara.yml"
        ]

    @pytest.mark.parametrize("folder", ["appalti-pubblici", "eurostat"])
    def test_new_rifiuta_una_scheda_esistente_in_qualunque_cartella(self, cards_dir, entry, folder):
        _write(cards_dir, "anac-bandi-gara", self.CARD, folder)
        assert bc.new_stub([entry], "anac-bandi-gara") == 1
        assert len(list(cards_dir.rglob("*.yml"))) == 1

    @pytest.mark.parametrize("source", ["", None, "../fuori", "a/b"])
    def test_new_senza_cartella_valida_non_scrive(self, cards_dir, entry, source):
        assert bc.new_stub([{**entry, "registry_source": source}], "anac-bandi-gara") == 1
        assert list(cards_dir.rglob("*.yml")) == []


class TestIncremental:
    """Il contratto delle schede incrementali: niente query se nulla è cambiato."""

    SERIES = """
    dataset: anac_bandi_gara
    blocks:
      - type: series
        mart: anac_bandi_gara__mart_annuale
        x: anno
        y: n_lotti
    """

    def test_build_card_registra_il_fingerprint(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        card = bc.build_card(entry, {"dataset": entry["slug"]}, _fetch({}), fingerprint="abc")
        assert card["fingerprint"] == "abc"

    def test_fingerprint_cambia_con_editoriale_e_pipeline(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {"run_id": "a"})
        base = bc.card_fingerprint(entry, "dataset: anac_bandi_gara\n")
        assert base == bc.card_fingerprint(entry, "dataset: anac_bandi_gara\n")
        assert base != bc.card_fingerprint(entry, "dataset: anac_bandi_gara\ntitle: X\n")

        monkeypatch.setattr(bc, "latest_run", lambda slug: {"run_id": "b"})
        assert base != bc.card_fingerprint(entry, "dataset: anac_bandi_gara\n")

    def test_fingerprint_cambia_col_catalogo(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        base = bc.card_fingerprint(entry, "")
        assert base != bc.card_fingerprint({**entry, "clean_rows": 999}, "")

    def test_riusa_senza_interrogare_i_mart(self, cards_dir, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        _write(cards_dir, "anac-bandi-gara", self.SERIES)
        by_slug = {entry["slug"]: entry}
        specs, errors = bc.load_specs(by_slug)
        assert errors == []
        calls = []

        def fetch(mart, columns):
            calls.append(mart)
            return []

        first, report = bc.build_all(specs, by_slug, {}, fetch)
        assert report[0]["state"] == "query"
        assert calls == ["anac_bandi_gara__mart_annuale"]

        second, report = bc.build_all(specs, by_slug, first, fetch)
        assert report[0]["state"] == "riuso"
        assert second == first
        assert calls == ["anac_bandi_gara__mart_annuale"]  # nessuna nuova query

    def test_force_e_only_forzano_il_rebuild(self, cards_dir, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        _write(cards_dir, "anac-bandi-gara", self.SERIES)
        by_slug = {entry["slug"]: entry}
        specs, _ = bc.load_specs(by_slug)
        first, _ = bc.build_all(specs, by_slug, {}, _fetch({}))

        _, forced = bc.build_all(specs, by_slug, first, _fetch({}), force=True)
        assert forced[0]["state"] == "query"

        # `only` accetta sia lo slug DI sia lo url_slug.
        _, only_slug = bc.build_all(
            specs, by_slug, first, _fetch({}), only=frozenset({"anac-bandi-gara"})
        )
        assert only_slug[0]["state"] == "query"

    def test_only_non_pota_le_altre_schede(self, cards_dir, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        _write(cards_dir, "anac-bandi-gara", self.SERIES)
        _write(cards_dir, "altro-ds", "dataset: altro_ds\n")
        by_slug = {
            entry["slug"]: entry,
            "altro_ds": {**entry, "slug": "altro_ds", "url_slug": "altro-ds"},
        }
        specs, errors = bc.load_specs(by_slug)
        assert errors == []
        first, _ = bc.build_all(specs, by_slug, {}, _fetch({}))

        cards, report = bc.build_all(
            specs, by_slug, first, _fetch({}), only=frozenset({"anac-bandi-gara"})
        )
        states = {row["url_slug"]: row["state"] for row in report}
        assert states == {"anac-bandi-gara": "query", "altro-ds": "riuso"}
        assert set(cards) == {"anac-bandi-gara", "altro-ds"}

    def test_le_schede_rimosse_spariscono(self, cards_dir, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        _write(cards_dir, "anac-bandi-gara", self.SERIES)
        by_slug = {entry["slug"]: entry}
        specs, _ = bc.load_specs(by_slug)
        first, _ = bc.build_all(specs, by_slug, {}, _fetch({}))

        cards, report = bc.build_all({}, by_slug, first, _fetch({}))

        assert cards == {}
        assert report == []


class TestPoints:
    def test_filtra_anno_corrente(self):
        rows = [{"x": 2024, "y": 1}, {"x": 2025, "y": 2}, {"x": 2026, "y": 3}]
        assert bc._points(rows, until=2025) == [
            {"x": 2024, "y": 1},
            {"x": 2025, "y": 2},
        ]

    def test_piu_righe_per_anno_e_errore(self):
        # T-A: il dedup silenzioso teneva l'ultima riga (Veneto) al posto del totale.
        rows = [{"x": 2024, "y": 1}, {"x": 2025, "y": 2}, {"x": 2025, "y": 3}]
        with pytest.raises(ValueError, match="più righe per lo stesso anno"):
            bc._points(rows, until=2025, mart="m__mart")

    def test_scarta_righe_senza_misura(self):
        rows = [{"x": 2024, "y": None}, {"x": 2025, "y": 2}]
        assert bc._points(rows, until=2025) == [{"x": 2025, "y": 2}]


class TestComposition:
    def test_aggrega_per_anno_e_gruppo(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "composition",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "y": "valore",
                    "by": "gruppo",
                }
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "group": "a", "y": 1},
                {"x": 2024, "group": "a", "y": 2},
                {"x": 2025, "group": "b", "y": 4},
                {"x": 2026, "group": "c", "y": 99},
            ]
        }
        card = bc.build_card(entry, spec, _fetch(rows))
        block = card["blocks"][0]
        assert block["normalize"] is True
        assert block["groups"] == ["a", "b"]
        assert block["data"] == [
            {"x": 2024, "group": "a", "y": 3},
            {"x": 2025, "group": "b", "y": 4},
        ]


class TestMap:
    def test_ultimo_anno_e_somma_per_regione(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "map",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "dimension": "regione",
                    "measure": "valore",
                    "aggregation": "sum",
                }
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "region": "Lazio", "value": 99},
                {"x": 2025, "region": "Lazio", "value": 1},
                {"x": 2025, "region": "Lazio", "value": 2},
                {"x": 2025, "region": "Lombardia", "value": 3},
                {"x": 2026, "region": "Sicilia", "value": 100},
            ]
        }
        block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
        assert block["year"] == 2025
        assert block["aggregation"] == "sum"
        assert block["data"] == [
            {"region": "Lazio", "value": 3},
            {"region": "Lombardia", "value": 3},
        ]

    def test_piu_righe_per_area_senza_aggregazione_e_errore(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "map",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "dimension": "regione",
                    "measure": "valore",
                }
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2025, "region": "Lazio", "value": 1},
                {"x": 2025, "region": "Lazio", "value": 2},
            ]
        }
        with pytest.raises(ValueError, match="più righe per la stessa area"):
            bc.build_card(entry, spec, _fetch(rows))

    def test_aggregazione_avg_e_median(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2025, "region": "Lazio", "value": 10},
                {"x": 2025, "region": "Lazio", "value": 30},
                {"x": 2025, "region": "Lazio", "value": 20},
            ]
        }
        for aggregation, expected in [("avg", 20.0), ("median", 20.0)]:
            spec = {
                "dataset": entry["slug"],
                "blocks": [
                    {
                        "type": "map",
                        "mart": "anac_bandi_gara__mart_annuale",
                        "x": "anno",
                        "dimension": "regione",
                        "measure": "valore",
                        "aggregation": aggregation,
                    }
                ],
            }
            block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
            assert block["aggregation"] == aggregation
            assert block["data"] == [{"region": "Lazio", "value": expected}]

    def test_livello_provincia_accettato_e_reportato(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "map",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "dimension": "provincia",
                    "measure": "valore",
                    "level": "province",
                }
            ],
        }
        rows = {"anac_bandi_gara__mart_annuale": [{"x": 2025, "region": "TO", "value": 3}]}
        block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
        assert block["level"] == "province"
        assert block["data"] == [{"region": "TO", "value": 3}]

    def test_livello_non_valido(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: map
                mart: anac_bandi_gara__mart_annuale
                x: anno
                dimension: regione
                measure: valore
                level: comuni
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("`level` deve essere uno di" in e for e in errors)

    def test_aggregazione_non_valida(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: map
                mart: anac_bandi_gara__mart_annuale
                x: anno
                dimension: regione
                measure: valore
                aggregation: weighted_mean
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("`aggregation` deve essere uno di" in e for e in errors)


class TestWhere:
    def test_filtra_le_righe(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "series",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "y": "valore",
                    "where": {"livello": "nazionale"},
                }
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "y": 10, "livello": "nazionale"},
                {"x": 2025, "y": 20, "livello": "nazionale"},
                {"x": 2025, "y": 999, "livello": "provincia"},
            ]
        }
        block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
        assert block["data"] == [{"x": 2024, "y": 10}, {"x": 2025, "y": 20}]

    def test_where_non_mappa(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: n_lotti
                where: [livello, nazionale]
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("'where' deve essere una mappa" in e for e in errors)

    def test_where_lista_di_scalari_accettata(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: n_lotti
                where: {livello: [nazionale, regionale]}
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert errors == []

    def test_where_lista_non_valida(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: n_lotti
                where: {livello: [[nazionale]]}
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("lista non vuota di scalari" in e for e in errors)

    def test_where_valore_non_scalare(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: n_lotti
                where: {livello: {valore: nazionale}}
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("scalare o una lista di scalari" in e for e in errors)

    def test_where_lista_filtra_per_appartenenza(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        spec = {
            "dataset": entry["slug"],
            "blocks": [
                {
                    "type": "series",
                    "mart": "anac_bandi_gara__mart_annuale",
                    "x": "anno",
                    "y": "valore",
                    "where": {"livello": ["nazionale", "regionale"]},
                }
            ],
        }
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "y": 10, "livello": "nazionale"},
                {"x": 2025, "y": 20, "livello": "regionale"},
                {"x": 2025, "y": 999, "livello": "provincia"},
            ]
        }
        block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
        assert block["data"] == [{"x": 2024, "y": 10}, {"x": 2025, "y": 20}]


class TestSeriesBy:
    def _spec(self, **extra):
        block = {
            "type": "series_by",
            "mart": "anac_bandi_gara__mart_annuale",
            "x": "anno",
            "y": "valore",
            "dimension": "tecnologia",
            "dimension_label": "Tecnologia",
            "title": "Per tecnologia",
        }
        block.update(extra)
        return {"dataset": "anac_bandi_gara", "blocks": [block]}

    def test_validazione_campi(self, cards_dir, catalog):
        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series_by
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: valore
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("blocco series_by manca" in e and "dimension" in e for e in errors)

        _write(
            cards_dir,
            "anac-bandi-gara",
            """
            dataset: anac_bandi_gara
            blocks:
              - type: series_by
                mart: anac_bandi_gara__mart_annuale
                x: anno
                y: valore
                dimension: tecnologia
                colore: rosso
            """,
        )
        _, errors = bc.load_specs(catalog)
        assert any("campi non ammessi" in e for e in errors)

    def test_una_linea_per_gruppo_top_e_anno_corrente_escluso(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "group": "solare", "y": 1},
                {"x": 2025, "group": "solare", "y": 5},
                {"x": 2025, "group": "eolico", "y": 9},
                {"x": 2025, "group": "idro", "y": 2},
                {"x": 2026, "group": "solare", "y": 99},
            ]
        }
        block = bc.build_card(entry, self._spec(top=2), _fetch(rows))["blocks"][0]
        assert block["type"] == "series_by"
        # Top 2 per valore nell'ultimo anno completo (2025): eolico 9, solare 5.
        assert block["groups"] == ["eolico", "solare"]
        assert block["data"] == [
            {"x": 2024, "group": "solare", "y": 1},
            {"x": 2025, "group": "eolico", "y": 9},
            {"x": 2025, "group": "solare", "y": 5},
        ]
        assert block["dimension_label"] == "Tecnologia"
        assert block["y_label"] == "valore"

    def test_grano_duplicato_e_errore_esplicito(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2025, "group": "solare", "y": 1},
                {"x": 2025, "group": "solare", "y": 2},
            ]
        }
        with pytest.raises(ValueError, match="più righe per"):
            bc.build_card(entry, self._spec(), _fetch(rows))

    def test_where_lista_sul_gruppo(self, entry, monkeypatch):
        monkeypatch.setattr(bc, "latest_run", lambda slug: {})
        monkeypatch.setattr(bc, "last_complete_year", lambda: 2025)
        rows = {
            "anac_bandi_gara__mart_annuale": [
                {"x": 2024, "group": "solare", "y": 1, "livello": "nazionale"},
                {"x": 2025, "group": "eolico", "y": 2, "livello": "regionale"},
                {"x": 2025, "group": "idro", "y": 3, "livello": "provincia"},
            ]
        }
        spec = self._spec(where={"livello": ["nazionale", "regionale"]})
        block = bc.build_card(entry, spec, _fetch(rows))["blocks"][0]
        assert block["groups"] == ["eolico", "solare"]
        assert [p["group"] for p in block["data"]] == ["solare", "eolico"]
