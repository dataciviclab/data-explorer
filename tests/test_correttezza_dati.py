"""Regressione sui valori pubblicati da sei pagine con aggregazioni sbagliate.

Ogni test costruisce un input sintetico con il difetto che rompeva la pagina
(voci gerarchiche, elettori ripetuti per lista, due consultazioni nello stesso
anno, sotto-gruppi mescolati al totale, medie sommate, società ripetute) e
controlla il valore atteso, calcolato a mano. I dati sono inventati: nessuna
rete, nessun GCS. Ogni loader gira anche con le righe in ordine diverso.
"""

from __future__ import annotations

import contextlib
import io
import json
import re
import runpy
from datetime import date

import pytest

from test_loader_determinism import DATA, ROOT, _util, _views, write_parquet


@pytest.fixture
def run(tmp_path, monkeypatch):
    """run(loader, file={slug: (colonne, righe)}) → output JSON del loader."""

    def _esegui(name, file, years=()):
        outputs = []
        for seed in (None, 1, 2):
            refs = {slug: write_parquet(tmp_path / f"{slug}-{seed}.parquet", cols, rows, seed)
                    for slug, (cols, rows) in file.items()}
            monkeypatch.chdir(ROOT)
            monkeypatch.setattr(_util, "get_location", lambda slug: {"type": "local", "path": slug})
            monkeypatch.setattr(_util, "single_file_ref", lambda slug, location=None: refs[slug])
            monkeypatch.setattr(_util, "_parquet_refs", lambda slug, yrs, location=None: [refs[slug]])
            monkeypatch.setattr(_util, "_parquet_exists", lambda *a, **k: True)
            monkeypatch.setattr(_views, "dataset_years", lambda slug, **_: list(years))
            monkeypatch.setattr(_views, "mart_urls", lambda ref, years=None: [refs[ref]])
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                runpy.run_path(str(DATA / f"{name}.json.py"), run_name="__main__")
            outputs.append(out.getvalue())
        assert len(set(outputs)) == 1, f"{name}: l'output dipende dall'ordine delle righe"
        return json.loads(outputs[0])

    return _esegui


# ── LEA: voci gerarchiche ───────────────────────────────────────────────────

LEA_METRICHE = ["importo_totale", "prestazioni_sanitarie", "personale_sanitario", "personale_amministrativo",
                "consumi_sanitari", "servizi_sanitari", "servizi_non_sanitari", "ammortamenti", "altri_costi"]
LEA_CLEAN = {"anno_riferimento": "INTEGER", "descrizione_regione": "VARCHAR", "codice_ente_ssn": "VARCHAR",
             "codice_voce_contabile": "VARCHAR", **{m: "DOUBLE" for m in LEA_METRICHE}}
# Ente da 100: 1A100 contiene 1A110; 49999 = 19999 + 29999 + 39999 + 48888.
LEA_VOCI = {"1A100": 10, "1A110": 10, "19999": 10, "2A100": 50, "29999": 50, "3A100": 38, "39999": 38,
            "48888": 2, "49999": 100}


def _lea_clean():
    righe = []
    for ente, peso in (("101", 1), ("102", 2), ("000", 5), ("999", 8)):
        for voce, importo in LEA_VOCI.items():
            righe.append((2024, "Abruzzo", ente, voce, *[importo * peso] * len(LEA_METRICHE)))
    return LEA_CLEAN, righe


def test_lea_il_totale_regionale_e_la_sola_riga_di_consolidato(run):
    out = run("bdap-lea-regioni", {"bdap_lea": _lea_clean()}, years=[2024])
    assert [(r["descrizione_regione"], r["importo_totale"]) for r in out] == [("Abruzzo", 800)]
    assert out[0]["personale_sanitario"] == 800


def test_lea_macro_aree_dal_consolidato_e_quadratura_con_il_totale(run):
    out = run("bdap-lea-macro", {"bdap_lea": _lea_clean()}, years=[2024])
    assert {r["descrizione_voce_contabile"]: r["importo_totale"] for r in out} == {
        "Prevenzione e sanità pubblica": 80, "Assistenza distrettuale": 400,
        "Assistenza ospedaliera": 304, "Ricerca": 16}
    assert sum(r["importo_totale"] for r in out) == 800, "le macro-aree sommano al totale 49999"


@pytest.mark.parametrize("loader, voce", [("bdap-lea-macro", "19999"), ("bdap-lea-regioni", "49999")])
def test_lea_due_consolidati_sono_un_errore(run, loader, voce):
    cols, righe = _lea_clean()
    doppia = [r for r in righe if r[2] == "999" and r[3] == voce]
    with pytest.raises(RuntimeError, match="più righe di consolidato"):
        run(loader, {"bdap_lea": (cols, righe + doppia)}, years=[2024])


@pytest.mark.parametrize("loader", ["bdap-lea-macro", "bdap-lea-regioni"])
def test_lea_senza_consolidato_e_un_errore(run, loader):
    cols, righe = _lea_clean()
    with pytest.raises(RuntimeError, match="nessuna riga di consolidato"):
        run(loader, {"bdap_lea": (cols, [r for r in righe if r[2] != "999"])}, years=[2024])


# ── Comunali: elettori ripetuti per lista ───────────────────────────────────

def test_comunali_affluenza_dai_mart(run):
    serie = {"anno": "INTEGER", "turno": "INTEGER", "elettori": "BIGINT", "votanti": "BIGINT", "comuni": "BIGINT"}
    ranking = {"anno": "INTEGER", "data_elezione": "DATE", "regione": "VARCHAR", "comune": "VARCHAR",
               "candidato": "VARCHAR", "lista": "VARCHAR", "voti_candidato": "BIGINT", "elettori": "BIGINT"}
    out = run("elezioni-comunali", {
        # Grande comune con 50% e piccolo con 80%: pesati una volta, 51%.
        "elezioni_comunali__mart_serie_italia": (serie, [
            (2011, 1, 10, 9, 1), (2016, 1, 3000, 1530, 2), (2016, 2, 900, 300, 1), (2021, 1, 1000, 400, 1)]),
        "elezioni_comunali__mart_serie_regione": ({"regione": "VARCHAR", **serie}, [
            ("LAZIO", 2016, 1, 3000, 1530, 2), ("LAZIO", 2021, 1, 600, 240, 1), ("LAZIO", 2021, 2, 600, 60, 1),
            ("UMBRIA", 2021, 1, 400, 160, 1)]),
        "elezioni_comunali__mart_ranking_candidato": (ranking, [
            (2011, "2011-05-15", "LAZIO", "VECCHIO", "ZETA", "L0", 9999, 10),
            (2016, "2016-06-05", "LAZIO", "ALFA", "ROSSI", "L1", 900, 2900),
            (2021, "2021-10-03", "LAZIO", "ALFA", "ROSSI", "L2", 200, 600),
            (2016, "2016-06-05", "LOMBARDIA", "PEGLIO", "BIANCHI", "L3", 50, 100),
            (2016, "2016-06-05", "MARCHE", "PEGLIO", "VERDI", "L4", 40, 100)]),
    })
    assert [(t["anno"], t["elettori"], t["affluenza"]) for t in out["trend"]] == [(2016, 3000, 51.0), (2021, 1000, 40.0)]
    assert [(r["regione"], r["elettori"], r["affluenza"]) for r in out["per_regione"]] == [
        ("LAZIO", 600, 40.0), ("UMBRIA", 400, 40.0)]
    # Chi si ricandida compare una volta, con il risultato migliore e i suoi elettori.
    assert [(s["candidato"], s["voti"], s["elettori"]) for s in out["top_sindaci"]] == [
        ("ROSSI", 900, 2900), ("BIANCHI", 50, 100), ("VERDI", 40, 100)]
    # PEGLIO esiste in due regioni: sono due comuni.
    assert out["kpi"] == {"tot_comuni": 3, "first_year": 2016, "last_year": 2021,
                          "affluenza_first": 51.0, "affluenza_last": 40.0}


# ── Referendum: due consultazioni nello stesso anno ─────────────────────────

def test_referendum_due_consultazioni_nello_stesso_anno(run):
    cols = {"anno": "INTEGER", "data_elezione": "DATE", "num_quesito": "BIGINT", "elettori": "BIGINT",
            "votanti": "BIGINT", "voti_si": "BIGINT", "voti_no": "BIGINT"}
    out = run("elezioni-referendum", {
        "elezioni_referendum__mart_serie_quesito": (cols, [
            (1974, "1974-05-12", 1, 100, 90, 40, 50),
            (2016, "2016-04-17", 1, 1000, 300, 250, 50), (2016, "2016-12-04", 1, 1000, 700, 280, 420)]),
        "elezioni_referendum__mart_serie_regione": ({"regione": "VARCHAR", **cols}, [
            ("LAZIO", 2016, "2016-04-17", 1, 1000, 300, 250, 50), ("LAZIO", 2016, "2016-12-04", 1, 600, 420, 168, 252),
            ("UMBRIA", 2016, "2016-12-04", 1, 400, 280, 112, 168), ("UMBRIA", 2016, "2016-12-04", 2, 400, 1, 1, 0)]),
    })
    # Fuse per anno darebbero un solo punto: 50% di affluenza e 53% di Sì.
    assert [(t["data"], t["anno"], t["affluenza"], t["pct_si"]) for t in out["trend"]] == [
        ("2016-04-17", 2016, 30.0, 83.3), ("2016-12-04", 2016, 70.0, 40.0)]
    assert out["kpi"]["tot_referendum"] == 2
    assert [(r["regione"], r["elettori"], r["pct_si"]) for r in out["per_regione"]] == [
        ("LAZIO", 600, 40.0), ("UMBRIA", 400, 40.0)]


# ── Densità abitativa: sotto-gruppi mescolati al totale ─────────────────────

CROWDING = {"anno": "INTEGER", "ref_area_codice": "VARCHAR", "titolo_godimento": "VARCHAR",
            "numero_componenti_nucleo": "INTEGER", "tipologia_nucleo_codice": "VARCHAR", "numero_figli": "INTEGER",
            "numero_anziani": "INTEGER", "quintile_reddito_codice": "VARCHAR",
            "sesso_percettore_principale_codice": "VARCHAR", "eta_percettore_principale_codice": "VARCHAR",
            "titolo_studio_percettore_codice": "VARCHAR", "condizione_professionale_percettore_codice": "VARCHAR",
            "componenti_per_100mq": "DOUBLE"}


def _crowding(titolo, valore, componenti=99):
    return (2025, "IT", titolo, componenti, "99", 9, 9, "9", "9", "9", "99", "99", valore)


def test_densita_abitativa_usa_la_riga_di_totale(run):
    righe = [_crowding("Affitto", 3.0), _crowding("Proprietà", 2.4), _crowding("Totale famiglie", 2.5),
             _crowding("Totale famiglie", 1.5, 1), _crowding("Totale famiglie", 5.0, 5)]
    out = run("housing-crowding", {"istat_housing_crowding": (CROWDING, righe)})
    assert {r["titolo_godimento"]: r["componenti_per_100mq"] for r in out} == {
        "Affitto": 3.0, "Proprietà": 2.4, "Totale famiglie": 2.5}


def test_densita_abitativa_due_totali_sono_un_errore(run):
    righe = [_crowding("Affitto", 3.0), _crowding("Affitto", 3.1)]
    with pytest.raises(RuntimeError, match="più righe di totale"):
        run("housing-crowding", {"istat_housing_crowding": (CROWDING, righe)})


def test_densita_abitativa_senza_totali_e_un_errore(run):
    with pytest.raises(RuntimeError, match="nessuna riga di totale"):
        run("housing-crowding", {"istat_housing_crowding": (CROWDING, [_crowding("Affitto", 3.0, 1)])})


# ── Reparti di ricovero: medie sommate ──────────────────────────────────────

REPARTI = {"regione": "VARCHAR", "disciplina": "VARCHAR", "tipo_struttura": "VARCHAR",
           "posti_letto_degenza_ordinaria": "INTEGER", "posti_letto_day_hospital": "INTEGER",
           "posti_letto_day_surgery": "INTEGER", "posti_letto_utilizzati": "INTEGER",
           "degenza_media_ordinaria": "DOUBLE", "tasso_utilizzo": "DOUBLE", "num_dimessi": "VARCHAR"}


def test_reparti_degenza_media_pesata_per_i_dimessi(run):
    righe = [("LAZIO", "CARDIOLOGIA", "AO", 20, 1, 0, 18, 4.0, 90.0, "3.000"),
             ("LAZIO", "CARDIOLOGIA", "AO", 10, 0, 2, 8, 8.0, 80.0, "1.000"),
             ("LAZIO", "CARDIOLOGIA", "AO", 5, 0, 0, 0, None, None, None)]
    out = run("reparti-ricovero", {"reparti_ricovero": (REPARTI, righe)})
    assert len(out) == 1
    # (4 × 3000 + 8 × 1000) / 4000 = 5; la somma dava 12.
    assert out[0]["degenza_media_ordinaria"] == 5.0
    assert out[0]["dimessi"] == 4000
    assert out[0]["posti_letto_degenza_ordinaria"] == 35
    assert "tasso_utilizzo" not in out[0], "un tasso sommato non va pubblicato"


def test_reparti_dimessi_non_numerici_sono_un_errore(run):
    righe = [("LAZIO", "CARDIOLOGIA", "AO", 20, 1, 0, 18, 4.0, 90.0, "n.d.")]
    with pytest.raises(RuntimeError, match="num_dimessi"):
        run("reparti-ricovero", {"reparti_ricovero": (REPARTI, righe)})


# ── Partecipazioni MEF: società ripetute ────────────────────────────────────

MEF = {"anno": "INTEGER", "amministrazione_categoria": "VARCHAR", "partecipata_settore_attivita": "VARCHAR",
       "partecipata_denominazione": "VARCHAR", "partecipata_codice_fiscale": "VARCHAR",
       "totale_oneri_importo_impegnato": "BIGINT", "quota_partecipazione_diretta": "DOUBLE",
       "partecipata_numero_di_addetti": "BIGINT"}


def test_mef_addetti_una_volta_per_societa(run):
    righe = [
        # Tre Comuni nella stessa società: due con quota e oneri identici.
        (2022, "Comuni", "Terziario", "ACQUE", "A", 10, 1.0, 1000),
        (2022, "Comuni", "Terziario", "ACQUE", "A", 10, 1.0, 1000),
        (2022, "Comuni", "Terziario", "ACQUE", "A", 20, 10.0, 1000),
        (2022, "Comuni", "Secondario", "GAS", "B", 0, None, 50),
        (2022, "Regioni", "Terziario", "ACQUE", "A", 100, 60.0, 1000),
    ]
    out = run("mef-partecipazioni", {"mef_partecipazioni": (MEF, righe)}, years=[2022])
    righe_out = {(r["categoria"], r["settore"]): r for r in out["righe"]}
    comuni = righe_out["Comuni", "Terziario"]
    assert (comuni["num_partecipate"], comuni["societa_distinte"]) == (3, 1)
    assert (comuni["totale_oneri"], comuni["totale_addetti"]) == (40, 1000)
    assert (comuni["quota_media"], comuni["num_quote"]) == (4.0, 3)
    gas = righe_out["Comuni", "Secondario"]
    assert (gas["quota_media"], gas["num_quote"]) == (None, 0), "senza quota diretta la media non è zero"
    # ACQUE sta in due categorie: nel totale dell'anno conta una volta.
    assert out["totali"] == [{"anno": 2022, "num_partecipate": 5, "societa_distinte": 2, "totale_oneri": 140,
                              "totale_addetti": 1050, "quota_media": 18.0, "num_quote": 4}]


def _mef_esclusi(cf="[{}]".format):
    """I quattro valori esclusi, gli altri anni delle stesse società e una società senza codice fiscale."""
    its, gesesa, acea = ("90021020640", "ITS"), ("00934000621", "GESESA"), ("05848061007", "ACEA")
    valori = [(2020, its, 39129), (2021, its, 39129), (2022, its, 1),
              (2020, gesesa, 7697), (2021, gesesa, 87),
              (2020, acea, 1552), (2023, acea, 162633)]
    righe = [(anno, "Comuni", "Secondario", nome, cf(codice), 10, 1.0, addetti)
             for anno, (codice, nome), addetti in valori]
    return righe + [(anno, "Comuni", "Secondario", "SENZA CF", None, 5, 3.0, 20) for anno in range(2020, 2024)]


@pytest.mark.parametrize("cf", ["[{}]".format, str], ids=["parentesi", "senza-parentesi"])
def test_mef_quattro_valori_non_plausibili_esclusi_solo_dagli_addetti(run, cf):
    out = run("mef-partecipazioni", {"mef_partecipazioni": (MEF, _mef_esclusi(cf))}, years=[2020, 2021, 2022, 2023])
    assert {t["anno"]: (t["totale_addetti"], t["societa_distinte"], t["totale_oneri"]) for t in out["totali"]} == {
        2020: (1572, 4, 35),  # esclusi ITS e GESESA, resta ACEA
        2021: (107, 3, 25),   # escluso ITS, resta GESESA
        2022: (21, 2, 15),
        2023: (20, 2, 15),    # esclusa ACEA
    }


@pytest.mark.parametrize("anno, societa", [(2020, "ITS"), (2021, "ITS"), (2020, "GESESA"), (2023, "ACEA")])
@pytest.mark.parametrize("modo", ["riga assente", "valore corretto"])
def test_mef_esclusione_senza_la_sua_riga_e_un_errore(run, anno, societa, modo):
    righe = [r if (r[0], r[3]) != (anno, societa) else (*r[:7], 50) for r in _mef_esclusi()]
    if modo == "riga assente":
        righe = [r for r in righe if (r[0], r[3]) != (anno, societa)]
    with pytest.raises(RuntimeError, match="esclusione da rivedere"):
        run("mef-partecipazioni", {"mef_partecipazioni": (MEF, righe)}, years=[2020, 2021, 2022, 2023])


def test_mef_senza_anni_o_senza_righe_e_un_errore(run):
    with pytest.raises(RuntimeError, match="nessun anno"):
        run("mef-partecipazioni", {"mef_partecipazioni": (MEF, _mef_esclusi())}, years=[])
    with pytest.raises(RuntimeError, match="nessuna partecipazione"):
        run("mef-partecipazioni", {"mef_partecipazioni": (MEF, [
            (2022, None, "Secondario", "SENZA CATEGORIA", None, 5, 3.0, 20)])}, years=[2022])


def test_elezioni_senza_primo_turno_o_consultazioni_sono_un_errore(run):
    serie = {"anno": "INTEGER", "turno": "INTEGER", "elettori": "BIGINT", "votanti": "BIGINT", "comuni": "BIGINT"}
    with pytest.raises(RuntimeError, match="primo turno assente"):
        run("elezioni-comunali", {
            "elezioni_comunali__mart_serie_italia": (serie, [(2021, 2, 900, 300, 1)]),
            "elezioni_comunali__mart_serie_regione": ({"regione": "VARCHAR", **serie}, [("LAZIO", 2021, 2, 900, 300, 1)]),
            "elezioni_comunali__mart_ranking_candidato": (
                {"anno": "INTEGER", "data_elezione": "DATE", "regione": "VARCHAR", "comune": "VARCHAR",
                 "candidato": "VARCHAR", "lista": "VARCHAR", "voti_candidato": "BIGINT", "elettori": "BIGINT"},
                [(2021, "2021-10-17", "LAZIO", "ALFA", "ROSSI", "L1", 200, 900)])})
    quesito = {"anno": "INTEGER", "data_elezione": "DATE", "num_quesito": "BIGINT", "elettori": "BIGINT",
               "votanti": "BIGINT", "voti_si": "BIGINT", "voti_no": "BIGINT"}
    with pytest.raises(RuntimeError, match="nessuna consultazione"):
        run("elezioni-referendum", {
            "elezioni_referendum__mart_serie_quesito": (quesito, [(1974, "1974-05-12", 1, 100, 90, 40, 50)]),
            "elezioni_referendum__mart_serie_regione": ({"regione": "VARCHAR", **quesito}, [
                ("LAZIO", 1974, "1974-05-12", 1, 100, 90, 40, 50)])})


# ── Pagine: le medie si ricompongono con i pesi ─────────────────────────────

@pytest.mark.parametrize("pagina, vietato", [
    ("housing-crowding", r"d3\.mean\("),
    ("reparti-ricovero", r"d3\.mean\("),
    ("mef-partecipazioni", r"d3\.mean\(|d3\.sum\(filtered, d => d\.totale_addetti"),
    ("elezioni-referendum", r'x: "anno"'),
])
def test_le_pagine_non_fanno_medie_di_medie(pagina, vietato):
    testo = (ROOT / "src" / "dataset" / f"{pagina}.md").read_text(encoding="utf-8")
    assert not re.search(vietato, testo)


def test_la_data_della_consultazione_e_iso():
    assert _views.jsonable(date(2016, 12, 4)) == "2016-12-04"
