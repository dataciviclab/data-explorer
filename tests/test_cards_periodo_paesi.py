"""Producer delle schede: periodo delle classifiche e conteggio della seconda linea.

`first_year`/`last_year` nelle righe di un ranking e `n` nei punti di una serie,
solo se dichiarati nella scheda. Nessuna lettura dei mart: `fetch` di prova.
"""

from pathlib import Path

import pytest
import yaml
from scripts import build_cards as bc

ROOT = Path(bc.__file__).resolve().parents[1]
RANKING = {"type": "ranking", "mart": "m", "dimension": "geo", "measure": "delta", "first_year": "dal", "last_year": "al"}
SERIES = {
    "type": "series", "mart": "m", "x": "year", "y": "value",
    "where": {"iccs": "A", "unit": "P", "nuts_level": "country", "country": "IT"},
    "secondary": "media", "secondary_count": {"column": "country", "not_null": "percentile"},
}


@pytest.fixture(autouse=True)
def until(monkeypatch):
    monkeypatch.setattr(bc, "last_complete_year", lambda: 2024)


def _fetch(rows, calls=None):
    """Come `_views.project`: rinomina le colonne e fallisce se una manca nel mart."""
    def fetch(mart, columns):
        if calls is not None:
            calls.append((mart, columns))
        return [{alias: row[source] for alias, source in columns.items()} for row in rows]

    return fetch


def _errors(block):
    errors = []
    bc._validate_block(Path("x.yml"), block, {"slug": "x", "mart_refs": ["m"]}, errors)
    return errors


class TestPeriodo:
    def _rows(self, *periods):
        return [{"geo": f"Area {i}", "delta": 100 - i, "dal": a, "al": b} for i, (a, b) in enumerate(periods)]

    def test_periodo_per_riga(self):
        out = bc._ranking_block({**RANKING, "top": 2}, _fetch(self._rows((2008, 2024), (2015, 2023), (2010, 2020))))
        assert out["data"] == [
            {"label": "Area 0", "value": 100, "first_year": 2008, "last_year": 2024},
            {"label": "Area 1", "value": 99, "first_year": 2015, "last_year": 2023},
        ]

    def test_non_dichiarato_nessuna_colonna_e_riga_identica(self):
        block = {key: value for key, value in RANKING.items() if key not in ("first_year", "last_year")}
        calls = []
        out = bc._ranking_block(block, _fetch(self._rows((2008, 2024)), calls))
        assert out["data"] == [{"label": "Area 0", "value": 100}]
        assert calls == [("m", {"label": "geo", "value": "delta"})]

    @pytest.mark.parametrize("period", [(None, 2024), (2008, None), (2008.5, 2024), ("2008", 2024), (True, 2024), (float("nan"), 2024), (2024, 2008)])
    def test_periodo_non_valido_la_riga_resta_senza_periodo(self, period, capsys):
        out = bc._ranking_block(RANKING, _fetch(self._rows((2008, 2024), period)))
        assert out["data"][0] == {"label": "Area 0", "value": 100, "first_year": 2008, "last_year": 2024}
        assert out["data"][1] == {"label": "Area 1", "value": 99}
        assert "periodo non valido per ['Area 1']" in capsys.readouterr().err

    def test_anno_intero_in_virgola_mobile_e_periodo_di_un_anno(self):
        out = bc._ranking_block(RANKING, _fetch(self._rows((2008.0, 2024.0), (2020, 2020))))
        assert [(row["first_year"], row["last_year"]) for row in out["data"]] == [(2008, 2024), (2020, 2020)]
        assert all(type(row["first_year"]) is int for row in out["data"])

    def test_colonna_assente_nel_mart_errore(self):
        with pytest.raises(KeyError):
            bc._ranking_block(RANKING, _fetch([{"geo": "A", "delta": 1, "dal": 2008}]))

    def test_validazione(self):
        assert _errors(RANKING) == []
        assert any("vanno dichiarati insieme" in e for e in _errors({key: v for key, v in RANKING.items() if key != "last_year"}))
        for value in ("", None, 2008, ["dal"]):
            assert any("nome della colonna" in e for e in _errors({**RANKING, "first_year": value})), value
        assert any("non si usano con `x`" in e for e in _errors({**RANKING, "x": "year"}))
        assert any("campi non ammessi" in e for e in _errors({**SERIES, "first_year": "dal"}))


class TestConteggioSecondaLinea:
    def _row(self, year, country, value=10, percentile=0.5, media=20, **other):
        return {"iccs": "A", "unit": "P", "nuts_level": "country", "year": year, "country": country, "value": value, "media": media, "percentile": percentile, **other}

    def test_paesi_distinti_per_anno_con_gli_stessi_filtri(self):
        rows = [
            self._row(2023, "IT"), self._row(2023, "FR"), self._row(2023, "CH", percentile=None),
            self._row(2024, "IT"), self._row(2024, "FR"), self._row(2024, "DE"), self._row(2024, "DE"),
            # Fuori dal perimetro: altro reato, altra unità, altro livello, anno in corso.
            self._row(2024, "ES", iccs="B"), self._row(2024, "PT", unit="NR"), self._row(2024, "AT", nuts_level="NUTS3"), self._row(2025, "IT"),
        ]
        calls = []
        out = bc._series_block(SERIES, _fetch(rows, calls))
        assert out["data"] == [{"x": 2023, "y": 10, "s": 20, "n": 2}, {"x": 2024, "y": 10, "s": 20, "n": 3}]
        assert len(calls) == 1, "stessa lettura della serie"

    def test_percentile_zero_conta(self):
        out = bc._series_block(SERIES, _fetch([self._row(2024, "IT", percentile=0.0)]))
        assert out["data"][0]["n"] == 1

    def test_senza_media_o_senza_righe_nessun_n(self, capsys):
        out = bc._series_block(SERIES, _fetch([self._row(2023, "IT", media=None), self._row(2024, "IT", percentile=None)]))
        assert [("n" in point) for point in out["data"]] == [False, False]
        assert "assente per [2024]" in capsys.readouterr().err

    def test_non_dichiarato_punti_e_colonne_identici(self):
        block = {key: value for key, value in SERIES.items() if key != "secondary_count"}
        calls = []
        out = bc._series_block(block, _fetch([self._row(2024, "IT")], calls))
        assert out["data"] == [{"x": 2024, "y": 10, "s": 20}]
        assert set(calls[0][1]) == {"x", "y", "s", "iccs", "unit", "nuts_level", "country"}

    def test_validazione(self):
        assert _errors(SERIES) == []
        for value in (None, "country", {}, {"column": "country"}, {"column": "country", "not_null": ""}, {"column": "country", "not_null": "p", "where": "x"}):
            assert any("`secondary_count` deve essere" in e for e in _errors({**SERIES, "secondary_count": value})), value
        assert any("richiede `secondary`" in e for e in _errors({key: v for key, v in SERIES.items() if key != "secondary"}))


def test_scheda_eurostat_dichiara_periodo_e_paesi():
    spec = yaml.safe_load((ROOT / "catalog/cards/eurostat/eurostat-crime-nuts3.yml").read_text(encoding="utf-8"))
    (series,) = [b for b in spec["blocks"] if b["type"] == "series"]
    rankings = [b for b in spec["blocks"] if b["type"] == "ranking"]
    per_year = next(b for b in rankings if b["mart"] == "eurostat_crime_nuts3__mart_geo_benchmark")
    growth = next(b for b in rankings if b["mart"] == "eurostat_crime_nuts3__mart_trend")
    sintesi = next(b for b in rankings if b["mart"] == "eurostat_crime_nuts3__mart_sintesi")
    assert sintesi["where"] == {"iccs": "ICCS0502"}
    assert sintesi["dimension"] == "country"
    assert series["secondary_count"] == {"column": "country", "not_null": "percentile_eu"}
    assert (growth["first_year"], growth["last_year"]) == ("first_year", "last_year")
    assert "first_year" not in per_year
    assert per_year["dimension_label"] == growth["dimension_label"] == "Area NUTS 3"
    assert per_year["title"] == "Le dieci aree NUTS 3 con più furti denunciati"
    assert [b["title"] for b in spec["blocks"] if b["type"] == "map"] == ["Furti denunciati per area NUTS 3"]
    assert spec["description"] != spec["description_en"]
