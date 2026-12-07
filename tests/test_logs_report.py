"""Test del consuntivo egress dai usage log GCS (U-02, P5). Tutto offline."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import logs_report  # noqa: E402

T0 = logs_report.parse_instant("2026-12-08T08:00:00Z")
HOUR = 3600 * 1_000_000
DAY = 24 * HOUR
SNAP = "duckdb/v1.5.6(linux_amd64) python/3.12 dcl-data-explorer-snapshot/42 069cc9f9b5"
SNAP420 = "duckdb/v1.5.6(linux_amd64) python/3.12 dcl-data-explorer-snapshot/420 069cc9f9b5"
PRE = "duckdb/v1.5.6(linux_amd64) python/3.12 dcl-data-explorer-snapshot/42 egress-preflight 069cc9f9b5"
PRE_GZIP = PRE + ",gzip(gfe)"
PREFIXES = ["clean__usage_2026_12_08_08_", "clean__usage_2026_12_08_09_"]


def row(moment, user_agent, *, size=0, operation="GET_Object",
        bucket="dataciviclab-clean", obj="a/object.parquet", request_id=None):
    data = {
        "time_micros": str(moment) if moment is not None else "non-un-numero",
        "cs_user_agent": user_agent,
        "cs_operation": operation,
        "cs_bucket": bucket,
        "cs_bytes": "0",
        "sc_bytes": str(size),
        "cs_object": obj,
    }
    if request_id:
        data["s_request_id"] = request_id
    return data


def test_finestra_e_prefissi():
    assert logs_report.parse_window("2026-12-08T08:00:00Z/2026-12-08T09:30:00Z") == (
        T0,
        logs_report.parse_instant("2026-12-08T09:30:00Z"),
    )
    with pytest.raises(Exception):
        logs_report.parse_window("2026-12-08T09:00:00Z/2026-12-08T08:00:00Z")
    prefixes = logs_report.hour_prefixes(T0, T0 + 90 * 60 * 1_000_000)
    assert prefixes == [
        "clean__usage_2026_12_08_08_",
        "mart__usage_2026_12_08_08_",
        "clean__usage_2026_12_08_09_",
        "mart__usage_2026_12_08_09_",
        "clean__usage_2026_12_08_10_",
        "mart__usage_2026_12_08_10_",
    ]


def test_identita_con_confine_esatto():
    assert logs_report.identity(SNAP, 42) == "snapshot"
    assert logs_report.identity(PRE, 42) == "preflight"
    assert logs_report.identity(PRE_GZIP, 42) == "preflight"
    assert logs_report.identity(SNAP420, 42) is None
    assert logs_report.identity("dcl-data-explorer-build/42 069", 42) is None


def test_deduplicazione_per_request_id():
    rows = [row(T0, SNAP, size=10, request_id="r1"), row(T0 + 1, SNAP, size=20, request_id="r1")]
    assert len(logs_report.dedupe(rows)) == 1


def test_riepilogo_completo():
    rows = logs_report.dedupe([
        row(T0 + 10, SNAP, size=100, operation="GET_Object", bucket="dataciviclab-clean", request_id="a"),
        row(T0 + 20, PRE, size=0, operation="HEAD_Object", bucket="dataciviclab-clean", obj="b", request_id="b"),
        row(T0 + 30, PRE_GZIP, size=0, operation="HEAD_Object", bucket="dataciviclab-mart", obj="c", request_id="c"),
        row(T0 + 40, "duckdb/1 dcl-data-explorer-snapshot/41 069", size=999, request_id="d"),
        row(T0 + 50, "duckdb/1 dcl-unknown/0 069", size=5, request_id="e"),
        row(T0 - 10, SNAP, size=777, request_id="f"),
    ])
    report = logs_report.summarize(
        rows, run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    snap = report["identities"]["snapshot"]
    pre = report["identities"]["preflight"]
    assert (snap["rows"], snap["bytes"]) == (1, 100)
    assert snap["by_operation"] == {"GET_Object": 100}
    assert snap["by_bucket"] == {"dataciviclab-clean": 100}
    assert (pre["rows"], pre["bytes"]) == (2, 0)
    assert pre["by_operation"] == {"HEAD_Object": 0}
    assert pre["by_bucket"] == {"dataciviclab-clean": 0, "dataciviclab-mart": 0}
    assert report["total_bytes"] == 100
    assert report["other"]["rows"] == 2
    assert report["other"]["by_user_agent"][0]["user_agent"].endswith("41 069")
    assert report["unknown"]["data_window"] == 1
    assert report["p5"] == "verde"
    assert report["p5_reasons"] == []
    assert report["full_dynamic"]["bytes"] is None


def test_pendente_senza_tetto():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=None, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["p5"] == "pendente"
    assert any("tetto incrementale" in reason for reason in report["p5_reasons"])


def test_pendente_log_mancanti():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES[:1],
    )
    assert report["p5"] == "pendente"
    assert report["logs"]["missing"] == PREFIXES[1:]


def test_pendente_nessuna_riga_della_run():
    report = logs_report.summarize(
        [row(T0 + 1, "duckdb/1 altro/2", size=10)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["p5"] == "pendente"
    assert any("nessuna riga della run" in reason for reason in report["p5_reasons"])


@pytest.mark.parametrize("broken", ["time", "size"])
def test_pendente_righe_invalide(broken):
    rows = [row(None if broken == "time" else T0 + 1, SNAP, size=10)]
    if broken == "size":
        rows[0]["sc_bytes"] = "abc"
    report = logs_report.summarize(
        rows, run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["p5"] == "pendente"
    assert report["invalid_rows"]["count"] == 1


def test_finestre_sovrapposte_rifiutate():
    with pytest.raises(ValueError):
        logs_report.summarize(
            [], run_id=42, start_us=T0, end_us=T0 + HOUR,
            site_window=(T0 + HOUR // 2, T0 + 2 * HOUR),
        )


def test_finestra_sito_indipendente_e_unknown():
    rows = [
        row(T0 + 100, SNAP, size=7, request_id="s1"),
        row(T0 + 2100, SNAP, size=9, request_id="s2"),
        row(T0 + 2200, "duckdb/1 dcl-unknown/0", size=11, request_id="s3"),
    ]
    report = logs_report.summarize(
        rows, run_id=42, start_us=T0, end_us=T0 + 1000,
        site_window=(T0 + 2000, T0 + 3000),
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["identities"]["snapshot"]["bytes"] == 7
    assert report["site_window"]["rows"] == 2
    assert report["site_window"]["bytes"] == 20
    assert report["site_window"]["unknown_rows"] == 1
    assert report["unknown"]["site_window"] == 1


@pytest.mark.parametrize(("total", "ceiling", "limit", "outcome"), [
    (100, 200, 1_000, "verde"),
    (100, 100, 1_000, "verde"),
    (101, 100, 1_000, "oltre-tetto"),
    (101, 200, 100, "oltre-soglia"),
])
def test_esito_p5(total, ceiling, limit, outcome):
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=total)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=ceiling, limit_bytes=limit,
        expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["p5"] == outcome


def test_full_dinamico_riportato():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=200, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
        full_dynamic_bytes=500,
    )
    assert report["full_dynamic"]["bytes"] == 500


def test_tetto_non_valido_resta_pendente():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=90)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=100, ceiling_ok=False, ceiling_reason="artifact con 1 errori",
        expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["p5"] == "pendente"
    assert any("artifact" in reason for reason in report["p5_reasons"])


@pytest.mark.parametrize(("payload", "value", "reason_part"), [
    ({"ok": True, "errors": [], "incremental": {"bytes": 100, "unknown": []}}, 100, None),
    ({"ok": False, "errors": [], "incremental": {"bytes": 100, "unknown": []}}, None, "ok diverso"),
    ({"ok": True, "errors": ["errore"], "incremental": {"bytes": 100}}, None, "errori"),
    ({"ok": True, "errors": [], "incremental": {"bytes": 100, "unknown": ["f"]}}, None, "non verificabili"),
    ({"ok": True, "errors": [], "incremental": {"bytes": "100"}}, None, "intero"),
])
def test_validazione_del_tetto(payload, value, reason_part):
    ceiling, reason = logs_report.valid_ceiling(payload)
    assert ceiling == value
    if reason_part is None:
        assert reason is None
    else:
        assert reason_part in reason


def test_ora_senza_traffico_non_e_un_log_mancante():
    expected = ["clean__usage_2026_12_08_08_", "mart__usage_2026_12_08_08_"]
    found = ["clean__usage_2026_12_08_08_", "mart__usage_2026_12_08_09_"]
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + HOUR,
        ceiling_bytes=100, expected_prefixes=expected, found_prefixes=found,
    )
    assert report["logs"]["no_activity"] == [expected[1]]
    assert report["logs"]["missing"] == []
    assert report["p5"] == "verde"


def test_ore_non_consegnate_restano_pendenti():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + HOUR,
        ceiling_bytes=100, expected_prefixes=PREFIXES, found_prefixes=PREFIXES[:1],
    )
    assert report["logs"]["missing"] == PREFIXES[1:]
    assert report["p5"] == "pendente"


def test_la_deduplicazione_vale_anche_in_summarize():
    rows = [row(T0 + 1, SNAP, size=10, request_id="x"), row(T0 + 2, SNAP, size=90, request_id="x")]
    report = logs_report.summarize(
        rows, run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=100, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["identities"]["snapshot"]["bytes"] == 10
    assert report["ratio_incremental"] == 0.1


def test_rapporto_su_entrambi_i_tetti():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=50)], run_id=42, start_us=T0, end_us=T0 + DAY,
        ceiling_bytes=100, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
        full_dynamic_bytes=200,
    )
    assert report["ratio_incremental"] == 0.5
    assert report["ratio_full_dynamic"] == 0.25


def test_finestra_sito_log_non_consegnati():
    report = logs_report.summarize(
        [row(T0 + 1, SNAP, size=10)], run_id=42, start_us=T0, end_us=T0 + HOUR,
        site_window=(T0 + 2 * HOUR, T0 + 3 * HOUR),
        site_expected_prefixes=["clean__usage_2026_12_08_10_"],
        ceiling_bytes=100, expected_prefixes=PREFIXES, found_prefixes=PREFIXES,
    )
    assert report["site_logs"]["missing"] == ["clean__usage_2026_12_08_10_"]
    assert report["p5"] == "pendente"


def test_ora_dopo_la_fine_va_richiesta():
    # Run 13:50-14:10: i record dopo le 14 stanno nell'oggetto delle 15.
    # Se l'ora successiva alla fine non è consegnata, la completezza non passa.
    start = logs_report.parse_instant("2026-12-08T13:50:00Z")
    end = logs_report.parse_instant("2026-12-08T14:10:00Z")
    expected = logs_report.hour_prefixes(start, end, extra_hours=1)
    assert "clean__usage_2026_12_08_15_" in expected
    found = ["clean__usage_2026_12_08_14_", "mart__usage_2026_12_08_14_"]
    report = logs_report.summarize(
        [row(end - 1, SNAP, size=10)], run_id=42, start_us=start, end_us=end,
        ceiling_bytes=400, expected_prefixes=expected, found_prefixes=found,
    )
    assert "clean__usage_2026_12_08_15_" in report["logs"]["missing"]
    assert report["p5"] == "pendente"
