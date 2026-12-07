"""Test del consuntivo egress dai usage log GCS (U-02, P5). Tutto offline."""

from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import logs_report  # noqa: E402

T0 = logs_report.parse_instant("2026-12-08T08:00:00Z")
DAY = 24 * 3600 * 1_000_000


def row(moment: int, user_agent: str, *, size: int = 0, operation: str = "GET_Object",
        bucket: str = "dataciviclab-clean", obj: str = "a/object.parquet") -> dict[str, str]:
    return {
        "time_micros": str(moment),
        "cs_user_agent": user_agent,
        "cs_operation": operation,
        "cs_bucket": bucket,
        "cs_bytes": "0",
        "sc_bytes": str(size),
        "cs_object": obj,
    }


SNAP = "duckdb/v1.5.6(linux_amd64) python/3.12 dcl-data-explorer-snapshot/42 069cc9f9b5"
PRE = "duckdb/v1.5.6(linux_amd64) python/3.12 dcl-data-explorer-snapshot/42 egress-preflight 069cc9f9b5"
PRE_GZIP = PRE + ",gzip(gfe)"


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
    ]


def test_riepilogo_per_identita_operazione_e_bucket():
    rows = [
        row(T0 + 10, SNAP, size=100, operation="GET_Object", bucket="dataciviclab-clean"),
        row(T0 + 20, PRE, size=0, operation="HEAD_Object", bucket="dataciviclab-clean", obj="b"),
        row(T0 + 30, PRE_GZIP, size=0, operation="HEAD_Object", bucket="dataciviclab-mart", obj="c"),
        row(T0 + 40, "duckdb/1 dcl-data-explorer-snapshot/41 069", size=999),
        row(T0 + 50, "duckdb/1 dcl-unknown/0 069", size=5),
        row(T0 - 10, SNAP, size=777),
    ]
    report = logs_report.summarize(rows, run_id=42, start_us=T0, end_us=T0 + DAY)
    snap = report["identities"]["snapshot"]
    pre = report["identities"]["preflight"]
    assert (snap["rows"], snap["bytes"]) == (1, 100)
    assert snap["operations"] == {"GET_Object": 1}
    assert snap["buckets"] == {"dataciviclab-clean": 1}
    assert (pre["rows"], pre["bytes"]) == (2, 0)
    assert pre["operations"] == {"HEAD_Object": 2}
    assert pre["buckets"] == {"dataciviclab-clean": 1, "dataciviclab-mart": 1}
    assert report["total_bytes"] == 100
    assert report["other_rows"] == 2
    assert report["unknown_ua_rows"] == 1
    assert report["top_objects"][0] == {"object": "a/object.parquet", "bytes": 100, "rows": 1}


def test_finestra_sito_contata_a_parte():
    rows = [row(T0 + 100, SNAP, size=7), row(T0 + 2100, SNAP, size=9)]
    report = logs_report.summarize(
        rows,
        run_id=42,
        start_us=T0,
        end_us=T0 + DAY,
        site_window=(T0 + 2000, T0 + 3000),
    )
    assert report["identities"]["snapshot"]["bytes"] == 7
    assert report["site_window"]["rows"] == 1
    assert report["site_window"]["bytes"] == 9


@pytest.mark.parametrize(("total", "ceiling", "limit", "outcome"), [
    (100, 200, 1_000, "verde"),
    (100, 100, 1_000, "verde"),
    (101, 100, 1_000, "oltre-tetto"),
    (101, 200, 100, "oltre-soglia"),
])
def test_esito_p5(total, ceiling, limit, outcome):
    assert logs_report.p5_outcome(total, ceiling_bytes=ceiling, limit_bytes=limit) == outcome
