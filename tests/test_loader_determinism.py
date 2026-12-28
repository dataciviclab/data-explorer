"""Determinismo dei sei loader corretti per U-02 (fase in ombra, come #327).

Un loader è deterministico se, a parità di input, produce gli stessi byte: lo
snapshot confronta gli sha256 dei file (SNAPSHOTS.md §4.3) e un file che cambia
senza che cambino gli input azzera la serie dell'ombra.

Per ogni loader:
  1. due esecuzioni sullo **stesso input** danno lo stesso sha256;
  2. lo stesso input con le righe in **ordine fisico diverso** dà lo stesso
     sha256. È la condizione che falliva prima della correzione: l'ordine delle
     righe lette in parallelo decideva l'ordine dei pareggi e degli addendi.

Gli input sono parquet sintetici locali, con pareggi e somme in virgola mobile
non associative costruiti apposta: nessuna rete, nessun GCS. Il loader gira con
`runpy`, come in produzione, con le sole funzioni di localizzazione dei file
sostituite.
"""

from __future__ import annotations

import contextlib
import csv
import hashlib
import io
import random
import runpy
import sys
from pathlib import Path

import duckdb
import pytest

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src" / "data"
if str(DATA) not in sys.path:
    sys.path.insert(0, str(DATA))

import _util  # noqa: E402
import _views  # noqa: E402

pytest.importorskip("lab_connectors.duckdb")
import lab_connectors.gcs as gcs  # noqa: E402

# Valori non associativi in DOUBLE: (1e16 + 1) - 1e16 + 1 = 1, ma
# 1 + 1 + 1e16 - 1e16 = 2. Un SUM nell'ordine di lettura dà risultati diversi.
FLOATS = [1e16, 1.0, -1e16, 1.0, 0.1, 0.2, 0.3]


def write_parquet(path: Path, columns: dict[str, str], rows: list[tuple], seed: int | None) -> str:
    """Scrive `rows` in un parquet; con `seed` le righe sono rimescolate."""
    path.parent.mkdir(parents=True, exist_ok=True)
    rows = list(rows)
    if seed is not None:
        random.Random(seed).shuffle(rows)
    # CSV intermedio: l'INSERT riga per riga di DuckDB è lento su migliaia di righe.
    csv_path = path.with_suffix(".csv")
    with csv_path.open("w", newline="", encoding="utf-8") as handle:
        csv.writer(handle).writerows(rows)
    con = duckdb.connect()
    con.execute("SET threads = 1")  # il file conserva l'ordine scelto qui
    types = ", ".join(f"'{c}': '{t}'" for c, t in columns.items())
    con.execute(f"CREATE TABLE t AS SELECT * FROM read_csv('{csv_path.as_posix()}', header = false, "
                f"columns = {{{types}}}, auto_detect = false)")
    # Più row group: la lettura parallela può restituirli in ordine diverso.
    group = max(2, len(rows) // 8)
    con.execute(f"COPY t TO '{path.as_posix()}' (FORMAT PARQUET, ROW_GROUP_SIZE {group})")
    con.close()
    return path.as_posix()


def run_loader(name: str, monkeypatch: pytest.MonkeyPatch, *, refs: dict[str, list[str]],
               years: dict[str, list[int]] | None = None, latest: dict[str, int] | None = None,
               last_complete: int = 2025, marts: dict[str, list[str]] | None = None,
               object_exists_error: Exception | None = None) -> str:
    """Esegue il loader sui file locali e restituisce lo sha256 dell'output."""
    monkeypatch.chdir(ROOT)
    monkeypatch.setattr(_util, "get_location", lambda slug: {"type": "local", "path": slug} if slug in refs else None)
    monkeypatch.setattr(_util, "single_file_ref", lambda slug, location=None: refs[slug][0] if slug in refs else None)
    monkeypatch.setattr(_util, "_parquet_refs", lambda slug, yrs, location=None: list(refs.get(slug, [])))
    monkeypatch.setattr(_views, "dataset_years", lambda slug, **_: list((years or {}).get(slug, [])))
    monkeypatch.setattr(_views, "latest_partition", lambda slug: (latest or {})[slug])
    monkeypatch.setattr(_views, "latest_year", lambda slug: (latest or {})[slug])
    monkeypatch.setattr(_util, "_parquet_exists", lambda *a, **k: True)
    monkeypatch.setattr(_views, "last_complete_year", lambda *a, **k: last_complete)
    monkeypatch.setattr(_views, "mart_urls", lambda ref, years=None: list((marts or {})[ref]))
    if object_exists_error is not None:
        monkeypatch.setattr(
            gcs,
            "object_exists",
            lambda *a, **k: (_ for _ in ()).throw(object_exists_error),
        )
    else:
        monkeypatch.setattr(gcs, "object_exists", lambda *a, **k: False)  # mart di voti-deputati assente
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        runpy.run_path(str(DATA / f"{name}.json.py"), run_name="__main__")
    text = out.getvalue()
    assert text.strip(), f"{name}: output vuoto"
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def assert_deterministic(build, run) -> None:
    """Stesso input due volte, poi stesso input in ordine fisico diverso."""
    same = build(None)
    first, second = run(same), run(same)
    assert first == second, "due esecuzioni sullo stesso input danno sha256 diversi"
    for seed in (1, 2, 3):
        assert run(build(seed)) == first, f"righe in ordine diverso (seed {seed}): sha256 diverso"


def test_bdap_spese_stato(tmp_path, monkeypatch):
    cols = {"esercizio_finanziario": "INTEGER", "macroaggregato": "VARCHAR", "missione": "VARCHAR",
            "previsioni_definitive_cp": "DOUBLE", "previsioni_definitive_cs": "DOUBLE"}
    rows = [(2024, "Spese correnti", m, v, v / 2) for m in ("Istruzione", "Difesa", "Salute") for v in FLOATS]
    rows += [(2025, "Spese correnti", "Istruzione", 5.0, 5.0)]

    def build(seed):
        return {"bdap_spese_stato": [write_parquet(tmp_path / f"bdap-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader("bdap-spese-stato", monkeypatch, refs=refs))


def test_mef_partecipazioni(tmp_path, monkeypatch):
    cols = {"anno": "INTEGER", "amministrazione_categoria": "VARCHAR", "partecipata_settore_attivita": "VARCHAR",
            "partecipata_denominazione": "VARCHAR", "partecipata_codice_fiscale": "VARCHAR",
            "totale_oneri_importo_impegnato": "BIGINT",
            "quota_partecipazione_diretta": "DOUBLE", "partecipata_numero_di_addetti": "BIGINT"}
    # 2022: nessun valore escluso dal loader
    rows = [(2022, "Comuni", settore, f"Società {i}", f"CF{i % 3}", 100 + i, q, i)
            for settore in ("Terziario", "Secondario") for i, q in enumerate(FLOATS)]

    def build(seed):
        return {"mef_partecipazioni": [write_parquet(tmp_path / f"mef-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "mef-partecipazioni", monkeypatch, refs=refs, years={"mef_partecipazioni": [2022]}))


def test_pnrr_progetti(tmp_path, monkeypatch):
    sintesi_cols = {"n_progetti": "INTEGER", "n_cup": "INTEGER", "tot_fin_pnrr": "DOUBLE",
                    "tot_fin_totale": "DOUBLE"}
    stato_cols = {"stato_avanzamento": "VARCHAR", "n_progetti": "INTEGER",
                  "tot_fin_pnrr": "DOUBLE", "tot_fin_totale": "DOUBLE", "pct_fin_pnrr": "DOUBLE"}
    missione_cols = {"missione": "VARCHAR", "descrizione_missione": "VARCHAR",
                     "n_progetti": "INTEGER", "tot_fin_totale": "DOUBLE"}
    fase_cols = {"fase_iter": "VARCHAR", "n_progetti": "INTEGER", "tot_fin_totale": "DOUBLE"}
    sintesi = [(3, 2, 150.0, 200.0)]
    stati = [("In corso", 2, 192e9, 192e9, 0.0), ("Concluso", 2, 15e9, 15e9, 0.0)]
    missioni = [(m, d, 1, v * 1e9) for m, d in (("M1", "Digitale"), ("M2", "Verde")) for v in FLOATS]
    fasi = [("Esecuzione", 2, 31e9), ("Collaudo", 2, 76e9)]

    def build(seed):
        return {
            "pnrr_progetti__mart_sintesi": [write_parquet(tmp_path / f"ps-{seed}.parquet", sintesi_cols, sintesi, seed)],
            "pnrr_progetti__mart_stato_avanzamento": [write_parquet(tmp_path / f"pa-{seed}.parquet", stato_cols, stati, seed)],
            "pnrr_progetti__mart_missione": [write_parquet(tmp_path / f"pm-{seed}.parquet", missione_cols, missioni, seed)],
            "pnrr_progetti__mart_composizione_fase_iter": [write_parquet(tmp_path / f"pf-{seed}.parquet", fase_cols, fasi, seed)],
        }

    assert_deterministic(build, lambda marts: run_loader("pnrr-progetti", monkeypatch, refs={}, marts=marts))

def _camera_deputati(tmp_path, seed):
    cols = {"persona_id": "BIGINT", "legislatura": "VARCHAR", "nome": "VARCHAR", "cognome": "VARCHAR"}
    rows = [(i, "repubblica_19", f"Nome{i}", f"Cognome{i}") for i in range(1, 31)]
    return write_parquet(tmp_path / f"dep-{seed}.parquet", cols, rows, seed)


def test_attivita_aula(tmp_path, monkeypatch):
    # 30 deputati con lo stesso numero di interventi: chi entra nei primi 15
    # dipendeva dall'ordine di lettura.
    icols = {"data": "DATE", "deputato_id": "BIGINT"}
    inter = [(f"2024-0{m}-10", dep) for dep in range(1, 31) for m in (1, 2)]
    rcols = {"data": "DATE", "deputato_id": "BIGINT"}
    rel = [(f"2024-03-{d:02d}", dep) for dep in range(1, 31) for d in (1, 2)]

    def build(seed):
        return {
            "camera_interventi": [write_parquet(tmp_path / f"int-{seed}.parquet", icols, inter, seed)],
            "camera_relatori": [write_parquet(tmp_path / f"rel-{seed}.parquet", rcols, rel, seed)],
            "camera_deputati_legislature": [_camera_deputati(tmp_path, seed)],
        }

    assert_deterministic(build, lambda refs: run_loader(
        "attivita-aula", monkeypatch, refs=refs, years={"camera_interventi": [2024]},
        latest={"camera_relatori": 19}, last_complete=2025))


def test_voti_deputati(tmp_path, monkeypatch):
    cols = {"data": "DATE", "votazione": "BIGINT", "deputato_id": "BIGINT", "sigla_gruppo": "VARCHAR", "voto": "VARCHAR"}
    # Gruppi con lo stesso numero di voti; deputati con la stessa percentuale.
    rows = [("2025-03-01", v, dep, gruppo, "FAVOREVOLE" if (v + dep) % 3 else "CONTRARIO")
            for gruppo, deps in (("AVS", range(1, 11)), ("APERRE", range(11, 21)), ("MISTO", range(21, 31)))
            for dep in deps for v in range(1, 11)]

    def build(seed):
        return {
            "camera_voti": [write_parquet(tmp_path / f"voti-{seed}.parquet", cols, rows, seed)],
            "camera_deputati_legislature": [_camera_deputati(tmp_path, seed)],
        }

    # HAVING COUNT(*) >= 100 nelle classifiche: 10 voti per deputato non
    # bastano, quindi qui si verifica `per_gruppo` e il trend.
    assert_deterministic(build, lambda refs: run_loader(
        "voti-deputati", monkeypatch, refs=refs, years={"camera_voti": [2025]}, latest={"camera_voti": 2025}))


def test_voti_deputati_classifiche(tmp_path, monkeypatch):
    cols = {"data": "DATE", "votazione": "BIGINT", "deputato_id": "BIGINT", "sigla_gruppo": "VARCHAR", "voto": "VARCHAR"}
    # 120 voti per deputato, stessa percentuale per tutti: pareggi nelle
    # classifiche di coerenza e dissenso (LIMIT 20 su 30 deputati).
    rows = [("2025-03-01", v, dep, "AVS" if dep <= 15 else "MISTO", "FAVOREVOLE" if v % 2 else "CONTRARIO")
            for dep in range(1, 31) for v in range(1, 121)]

    def build(seed):
        return {
            "camera_voti": [write_parquet(tmp_path / f"voti-c-{seed}.parquet", cols, rows, seed)],
            "camera_deputati_legislature": [_camera_deputati(tmp_path, seed)],
        }

    assert_deterministic(build, lambda refs: run_loader(
        "voti-deputati", monkeypatch, refs=refs, years={"camera_voti": [2025]}, latest={"camera_voti": 2025}))

    # Su GcsObjectError (403/5xx/rete) il loader usa il fallback raw, come per 404.
    refs = build(None)
    fallback = run_loader(
        "voti-deputati", monkeypatch, refs=refs,
        years={"camera_voti": [2025]}, latest={"camera_voti": 2025},
    )
    with_error = run_loader(
        "voti-deputati", monkeypatch, refs=refs,
        years={"camera_voti": [2025]}, latest={"camera_voti": 2025},
        object_exists_error=gcs.GcsObjectError(
            "dataciviclab-mart", "camera_voti/2025/mart_sintesi.parquet", status=403
        ),
    )
    assert with_error == fallback


def test_rna_aiuti_stato(tmp_path, monkeypatch):
    marts = {
        "rna_aiuti_stato__mart_aiuti_temporale": ({"anno": "INTEGER", "totale_esl": "DOUBLE"},
                                                  [(2024, v) for v in FLOATS]),
        "rna_aiuti_stato__mart_aiuti_tipo_beneficiario": (
            {"anno": "INTEGER", "tipo_beneficiario": "VARCHAR", "totale_esl": "DOUBLE"},
            [(2024, t, v) for t in ("Grande impresa", "PMI") for v in FLOATS]),
    }
    for ref, campo in (("rna_aiuti_stato__mart_aiuti_per_regione", "regione_beneficiario"),
                       ("rna_aiuti_stato__mart_aiuti_per_strumento", "strumento"),
                       ("rna_aiuti_stato__mart_aiuti_per_procedimento", "procedimento"),
                       ("rna_aiuti_stato__mart_aiuti_concedenti", "soggetto_concedente")):
        # Etichette con lo stesso importo totale (pareggi) e addendi non associativi.
        marts[ref] = ({campo: "VARCHAR", "totale_esl": "DOUBLE", "aiuti": "BIGINT"},
                      [(label, v, 1) for label in ("Sardegna", "Calabria", "Lazio") for v in FLOATS])

    def build(seed):
        return {ref: [write_parquet(tmp_path / f"{ref}-{seed}-{part}.parquet", cols, rows[part::2], seed)
                      for part in (0, 1)]
                for ref, (cols, rows) in marts.items()}

    def run(paths):
        return run_loader("rna-aiuti-stato", monkeypatch, refs={}, marts=paths)

    assert_deterministic(build, run)


# ── Tie-break nei loader toccati da P3 (15/12/2026) ─────────────────────────
# Ogni caso ha pareggi sul primo criterio di ordinamento (importo, totale,
# data) e un secondo criterio che li risolve: permutare l'input non deve
# cambiare l'output. Senza tie-break, DuckDB ordina i pareggi in modo libero.


def test_farmacie(tmp_path, monkeypatch):
    cols = {"regione": "VARCHAR", "comune": "VARCHAR", "provincia": "VARCHAR",
            "sigla_provincia": "VARCHAR", "descrizione_tipologia": "VARCHAR"}
    rows = [(regione, f"Comune {i}", f"Provincia {i % 3}", f"P{i % 3}", tipologia)
            for i, regione in enumerate(("Lombardia", "Lazio", "Lazio"))
            for tipologia in ("ordinaria", "Ordinara", "ORDINARIA")]

    def build(seed):
        return {"farmacie": [write_parquet(tmp_path / f"farmacie-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "farmacie", monkeypatch, refs=refs, latest={"farmacie": 2026}))


def test_cinque_per_mille(tmp_path, monkeypatch):
    cols = {"regione": "VARCHAR", "flag_ets_onlus": "BOOLEAN", "flag_asd": "BOOLEAN",
            "flag_comune": "BOOLEAN", "flag_ricerca_scientifica": "BOOLEAN",
            "flag_ricerca_sanitaria": "BOOLEAN", "flag_beni_culturali": "BOOLEAN",
            "flag_area_protetta": "BOOLEAN", "numero_scelte": "BIGINT",
            "importo_totale_erogabile": "DOUBLE", "denominazione": "VARCHAR",
            "sigla_provincia": "VARCHAR", "comune": "VARCHAR"}

    def row(regione, ente, importo, *, asd=False):
        return (regione, not asd, asd, False, False, False, False, False,
                10, importo, ente, "P1", "Comune")

    rows = [row("Lombardia", "Ente A", 100.0),
            row("Lazio", "Ente A", 100.0),
            row("Toscana", "Ente A", 100.0),
            row("Umbria", "Ente B", 300.0, asd=True),
            row("Marche", "Ente C", 300.0)]

    def build(seed):
        return {"ade_cinque_per_mille": [write_parquet(tmp_path / f"5x1000-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "cinque-per-mille", monkeypatch, refs=refs, latest={"ade_cinque_per_mille": 2025}))


def test_elezioni_comunali(tmp_path, monkeypatch):
    serie = {"anno": "INTEGER", "turno": "INTEGER", "elettori": "BIGINT", "votanti": "BIGINT", "comuni": "BIGINT"}
    ranking = {"anno": "INTEGER", "data_elezione": "DATE", "regione": "VARCHAR", "comune": "VARCHAR",
               "candidato": "VARCHAR", "lista": "VARCHAR", "voti_candidato": "BIGINT", "elettori": "BIGINT"}
    regioni = ("Lombardia", "Lazio", "Toscana")
    marts = {
        "elezioni_comunali__mart_serie_italia": (serie, [(2024, 1, 300, 180, 3), (2024, 2, 100, 60, 1)]),
        "elezioni_comunali__mart_serie_regione": (
            {"regione": "VARCHAR", **serie}, [(regione, 2024, 1, 100, 60, 1) for regione in regioni]),
        "elezioni_comunali__mart_ranking_candidato": (
            ranking, [(2024, "2024-06-09", regione, f"Comune {c}", "ROSSI", "LISTA", 100, 100)
                      for regione in regioni for c in range(10)]),
    }

    def build(seed):
        return {ref: [write_parquet(tmp_path / f"{ref}-{seed}.parquet", cols, rows, seed)]
                for ref, (cols, rows) in marts.items()}

    assert_deterministic(build, lambda m: run_loader("elezioni-comunali", monkeypatch, refs={}, marts=m))


def test_elezioni_politiche(tmp_path, monkeypatch):
    clean = {"data_elezione": "DATE", "camera_senato": "VARCHAR", "circoscrizione": "VARCHAR",
             "comune": "VARCHAR", "elettori_totali": "INTEGER", "votanti_totali": "INTEGER"}
    clean_rows = [
        ("2022-09-25", "C", "Circ A", "Comune 1", 100, 60),
        ("2022-09-25", "C", "Circ B", "Comune 2", 100, 60),
        ("2022-09-25", "C", "Circ C", "Comune 3", 100, 60),
    ]
    mart = {"anno": "INTEGER", "camera_senato": "VARCHAR", "lista": "VARCHAR", "tot_voti_lista": "BIGINT"}
    mart_rows = [(2022, "C", "Lista B", 100), (2022, "C", "Lista A", 100)]

    def build(seed):
        return {
            "elezioni_politiche": [write_parquet(tmp_path / f"politiche-{seed}.parquet", clean, clean_rows, seed)],
            "elezioni_politiche__mart_voti_per_lista": [
                write_parquet(tmp_path / f"politiche-mart-{seed}.parquet", mart, mart_rows, seed)],
        }

    assert_deterministic(build, lambda refs: run_loader(
        "elezioni-politiche", monkeypatch, refs=refs,
        marts={"elezioni_politiche__mart_voti_per_lista": refs["elezioni_politiche__mart_voti_per_lista"]}))


def test_elezioni_referendum(tmp_path, monkeypatch):
    cols = {"anno": "INTEGER", "data_elezione": "DATE", "num_quesito": "BIGINT", "elettori": "BIGINT",
            "votanti": "BIGINT", "voti_si": "BIGINT", "voti_no": "BIGINT"}
    marts = {
        "elezioni_referendum__mart_serie_quesito": (
            cols, [(2022, "2022-06-12", q, 300, 180, 90, 60) for q in (1, 2, 3)]),
        "elezioni_referendum__mart_serie_regione": (
            {"regione": "VARCHAR", **cols},
            [(regione, 2022, "2022-06-12", 1, 100, 60, 30, 20) for regione in ("Lombardia", "Lazio", "Toscana")]),
    }

    def build(seed):
        return {ref: [write_parquet(tmp_path / f"{ref}-{seed}.parquet", c, rows, seed)]
                for ref, (c, rows) in marts.items()}

    assert_deterministic(build, lambda m: run_loader("elezioni-referendum", monkeypatch, refs={}, marts=m))


def test_fts_eu_grants(tmp_path, monkeypatch):
    cols = {"anno": "INTEGER", "beneficiario_nome": "VARCHAR", "beneficiario_citta": "VARCHAR",
            "nome_programma": "VARCHAR", "flag_no_profit": "VARCHAR", "flag_ong": "VARCHAR",
            "tipo_beneficiario": "VARCHAR", "importo_contrattato": "DOUBLE"}
    rows = [
        (2024, "Ben A", "Roma", "Horizon Europe", "false", "false", "university", 100.0),
        (2024, "Ben A", "Roma", "LIFE", "false", "false", "university", 100.0),
        (2024, "Ben B", "Milano", "Erasmus+", "false", "false", "SME", 100.0),
        (2024, "Ben C", "Roma", "Digital Europe", "false", "false", "public", 100.0),
    ]

    def build(seed):
        return {"fts_eu_grants": [write_parquet(tmp_path / f"fts-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "fts-eu-grants", monkeypatch, refs=refs, years={"fts_eu_grants": [2024]}))


def test_pnrr_gare(tmp_path, monkeypatch):
    sintesi_cols = {"n_gare": "INTEGER", "n_cup": "INTEGER", "tot_importo_complessivo": "DOUBLE",
                    "tot_importo_aggiudicazione": "DOUBLE", "pct_aggiudicazione": "DOUBLE",
                    "min_data_pubblicazione": "TIMESTAMP", "max_data_pubblicazione": "TIMESTAMP"}
    serie_cols = {"anno": "INTEGER", "n_gare": "INTEGER", "n_cup": "INTEGER",
                  "tot_importo_complessivo": "DOUBLE", "tot_importo_aggiudicazione": "DOUBLE",
                  "pct_aggiudicazione": "DOUBLE"}
    sub_cols = {"codice_univoco_submisura": "VARCHAR", "descrizione_submisura": "VARCHAR",
                "n_gare": "INTEGER", "n_cup": "INTEGER", "tot_importo_complessivo": "DOUBLE",
                "tot_importo_aggiudicazione": "DOUBLE", "media_importo_aggiudicazione": "DOUBLE",
                "n_aggiudicate": "INTEGER"}
    proc_cols = {"descrizione_procedura_aggiudicazione": "VARCHAR", "n_gare": "INTEGER",
                 "tot_importo_aggiudicazione": "DOUBLE", "media_importo_aggiudicazione": "DOUBLE",
                 "n_aggiudicate": "INTEGER"}
    sintesi = [(2, 2, 1000.0, 500.0, 50.0, "2024-01-01 00:00:00", "2024-12-31 00:00:00")]
    serie = [(2017, 1, 1, 10.0, 5.0, 50.0), (2018, 2, 2, 20.0, 10.0, 50.0),
             (2024, 3, 2, 30.0, 15.0, 50.0)]
    sub = [(f"A{i}", "Sub A", 1, 1, v * 1e9, v * 1e9 / 2, 0.0, 1) for i, v in enumerate(FLOATS)]
    sub += [("B1", "Sub B", 3, 1, 5.0, 2.0, 0.0, 1)]
    proc = [("AFFIDAMENTO DIRETTO", 3, 10.0, 0.0, 1), ("PROCEDURA APERTA", 2, 5.0, 0.0, 1),
            ("NON DICHIARATA", 5, 1.0, 0.0, 0), ("VUOTA", 0, 0.0, 0.0, 0)]

    def build(seed):
        return {
            "pnrr_gare__mart_sintesi": [write_parquet(tmp_path / f"gs-{seed}.parquet", sintesi_cols, sintesi, seed)],
            "pnrr_gare__mart_serie_anno": [write_parquet(tmp_path / f"gy-{seed}.parquet", serie_cols, serie, seed)],
            "pnrr_gare__mart_submisura": [write_parquet(tmp_path / f"gu-{seed}.parquet", sub_cols, sub, seed)],
            "pnrr_gare__mart_procedura": [write_parquet(tmp_path / f"gp-{seed}.parquet", proc_cols, proc, seed)],
        }

    assert_deterministic(build, lambda marts: run_loader("pnrr-gare", monkeypatch, refs={}, marts=marts))

def test_pnrr_pagamenti(tmp_path, monkeypatch):
    sintesi_cols = {"tot_finanziamento": "DOUBLE", "tot_finanziamento_pnrr": "DOUBLE",
                    "tot_pagamenti": "DOUBLE", "tot_pagamenti_pnrr": "DOUBLE",
                    "tasso_assorbimento_pnrr_pct": "DOUBLE", "n_progetti_con_pagamenti": "INTEGER"}
    sub_cols = {"codice_univoco_submisura": "VARCHAR", "descrizione_submisura": "VARCHAR",
                "n_progetti": "INTEGER", "tot_finanziamento": "DOUBLE",
                "tot_finanziamento_pnrr": "DOUBLE", "tot_pagamenti": "DOUBLE",
                "tot_pagamenti_pnrr": "DOUBLE", "tasso_assorbimento_pnrr_pct": "DOUBLE"}
    fonti_cols = {"fonte": "VARCHAR", "importo_eur": "DOUBLE", "quota_pct": "DOUBLE"}
    sintesi = [(1000.0, 800.0, 500.0, 400.0, 50.0, 2)]
    sub = [(f"A{i}", "Sub A", 1, v * 1e6, v * 1e6, v * 1e6 / 2, v * 1e6 / 2, 0.0)
           for i, v in enumerate(FLOATS)]
    sub += [("B1", "Sub B", 3, 5e6, 5e6, 2.5e6, 2.5e6, 0.0)]
    fonti = [("PNRR", 400.0, 40.0), ("Stato", 200.0, 20.0), ("Privato", 100.0, 10.0)]

    def build(seed):
        return {
            "pnrr_pagamenti__mart_sintesi": [write_parquet(tmp_path / f"as-{seed}.parquet", sintesi_cols, sintesi, seed)],
            "pnrr_pagamenti__mart_submisura": [write_parquet(tmp_path / f"au-{seed}.parquet", sub_cols, sub, seed)],
            "pnrr_pagamenti__mart_composizione_fonte": [write_parquet(tmp_path / f"af-{seed}.parquet", fonti_cols, fonti, seed)],
        }

    assert_deterministic(build, lambda marts: run_loader("pnrr-pagamenti", monkeypatch, refs={}, marts=marts))

def test_silos_infrastrutture(tmp_path, monkeypatch):
    cols = {"livello": "VARCHAR", "progressivo": "INTEGER", "cup": "VARCHAR",
            "denominazione": "VARCHAR", "sistema_infrastrutturale": "VARCHAR",
            "soggetto_competente": "VARCHAR", "luogo_lavori": "VARCHAR",
            "stato_attuazione": "VARCHAR", "anno_ultimazione_previsto": "INTEGER",
            "costi_mln_euro": "DOUBLE", "disponibilita_mln_euro": "DOUBLE",
            "fabbisogno_mln_euro": "DOUBLE", "link_scheda": "VARCHAR"}
    rows = [
        ("Strategica", 1, None, "A", "Stradale", "Soggetto", "Luogo", "In corso", 2030,
         100.0, 50.0, 10.0, "https://example.org/1"),
        ("Strategica", 2, None, "B", "Stradale", "Soggetto", "Luogo", "In corso", 2030,
         100.0, 50.0, 10.0, "https://example.org/2"),
        ("Strategica", 3, "CUPX", "C", "Stradale", "Soggetto", "Luogo", "In corso", 2030,
         100.0, 50.0, 10.0, "https://example.org/3"),
    ]

    def build(seed):
        # Il loader scrive `meta.source_parquet`: stesso percorso a ogni build,
        # altrimenti l'hash cambierebbe per il nome del file e non per l'ordine.
        return {"silos_infrastrutture": [
            write_parquet(tmp_path / "silos.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "silos-infrastrutture", monkeypatch, refs=refs, latest={"silos_infrastrutture": 2024}))


def test_votazioni_camera(tmp_path, monkeypatch):
    cols = {"data": "DATE", "titolo": "VARCHAR", "approvato": "BOOLEAN",
            "richiesta_fiducia": "BOOLEAN", "favorevoli": "INTEGER", "contrari": "INTEGER",
            "astenuti": "INTEGER", "votanti": "INTEGER", "presenti": "INTEGER"}
    rows = [
        ("2024-01-01", "Titolo", True, False, 100, 50, 10, 160, 200),
        ("2024-01-01", "Titolo", False, False, 100, 50, 20, 170, 200),
        ("2024-01-01", "Titolo", True, True, 100, 50, 10, 160, 200),
    ]

    def build(seed):
        return {"camera_votazioni_sparql": [
            write_parquet(tmp_path / f"votazioni-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "votazioni-camera", monkeypatch, refs=refs, years={"camera_votazioni_sparql": [2024]}))
