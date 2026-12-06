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
               last_complete: int = 2025, marts: dict[str, list[str]] | None = None) -> str:
    """Esegue il loader sui file locali e restituisce lo sha256 dell'output."""
    monkeypatch.chdir(ROOT)
    monkeypatch.setattr(_util, "get_location", lambda slug: {"type": "local", "path": slug} if slug in refs else None)
    monkeypatch.setattr(_util, "single_file_ref", lambda slug, location=None: refs[slug][0] if slug in refs else None)
    monkeypatch.setattr(_util, "_parquet_refs", lambda slug, yrs, location=None: list(refs.get(slug, [])))
    monkeypatch.setattr(_views, "dataset_years", lambda slug, **_: list((years or {}).get(slug, [])))
    monkeypatch.setattr(_views, "latest_partition", lambda slug: (latest or {})[slug])
    monkeypatch.setattr(_views, "last_complete_year", lambda *a, **k: last_complete)
    monkeypatch.setattr(_views, "mart_urls", lambda ref, years=None: list((marts or {})[ref]))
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
            "partecipata_denominazione": "VARCHAR", "totale_oneri_importo_impegnato": "BIGINT",
            "quota_partecipazione_diretta": "DOUBLE", "partecipata_numero_di_addetti": "BIGINT"}
    rows = [(2023, "Comuni", settore, f"Società {i}", 100 + i, q, i)
            for settore in ("Terziario", "Secondario") for i, q in enumerate(FLOATS)]

    def build(seed):
        return {"mef_partecipazioni": [write_parquet(tmp_path / f"mef-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader(
        "mef-partecipazioni", monkeypatch, refs=refs, years={"mef_partecipazioni": [2023]}))


def test_pnrr_progetti(tmp_path, monkeypatch):
    cols = {"cup": "VARCHAR", "fin_totale": "DOUBLE", "fin_pnrr": "DOUBLE", "stato_avanzamento": "VARCHAR",
            "missione": "VARCHAR", "descrizione_missione": "VARCHAR", "descrizione_fase_iter": "VARCHAR"}
    # Stati e fasi con lo stesso conteggio (pareggi), importi non associativi.
    rows = [(f"C{s}{i}", v * 1e9, v * 1e9, stato, "M1", "Digitalizzazione", fase)
            for s, (stato, fase) in enumerate((("In corso", "Esecuzione"), ("Concluso", "Collaudo"), ("Avviato", "Progetto")))
            for i, v in enumerate(FLOATS)]

    def build(seed):
        return {"pnrr_progetti": [write_parquet(tmp_path / f"pnrr-{seed}.parquet", cols, rows, seed)]}

    assert_deterministic(build, lambda refs: run_loader("pnrr-progetti", monkeypatch, refs=refs))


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
