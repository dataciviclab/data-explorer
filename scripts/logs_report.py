#!/usr/bin/env python3
"""Consuntivo egress di una run dati dai usage log GCS (U-02, P5).

Legge gli usage log dei bucket `dataciviclab-clean` e `dataciviclab-mart`
(raccolti in `dataciviclab-logs`) e, per un `run_id` di `data.yml`, riporta i
byte **reali** separati per:

- identità: `dcl-data-explorer-snapshot/<run_id>` (loader e schede) e la
  variante `egress-preflight` (le `HEAD` del pre-flight);
- operazione: `GET_Object` vs `HEAD_Object`;
- bucket: clean vs mart.

Controlla anche:

- le righe con `dcl-unknown` nella finestra (non devono esserci);
- se indicata, la finestra dei job del sito (`site`, `broken-loader`,
  `equivalence`): non hanno identità GCS, quindi si verifica che nella loro
  fascia non ci siano righe, dichiarando il metodo.

Con `--preflight` confronta il reale con il tetto incrementale dell'artifact
`egress-preflight` e calcola l'esito `p5` (`verde`, `oltre-tetto`,
`oltre-soglia`) secondo il vocabolario della serie (`docs/shadow-series.json`).

È uno strumento operativo: non gira nel build del sito. Usa Application
Default Credentials (`gcloud auth application-default login`).

Uso::

    python scripts/logs_report.py --run-id 123 \\
        --window 2026-12-08T08:00:00Z/2026-12-08T09:30:00Z \\
        [--site-window 2026-12-08T09:40:00Z/2026-12-08T09:55:00Z] \\
        [--preflight egress-preflight.json] [--limit-bytes N] [--out report.json]
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

BUCKET = "dataciviclab-logs"
LOG_PREFIXES = ("clean_", "mart_")
DEFAULT_LIMIT_BYTES = 1_000_000_000
SNAPSHOT_IDENTITY = "snapshot"
PREFLIGHT_IDENTITY = "preflight"


def parse_instant(value: str) -> int:
    """Istante ISO (con o senza `Z`) in microsecondi UTC."""
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return int(moment.timestamp() * 1_000_000)


def parse_window(value: str) -> tuple[int, int]:
    """Finestra `inizio/fine` in microsecondi; inizio incluso, fine inclusa."""
    try:
        start, end = value.split("/", 1)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("finestra attesa come inizio/fine") from exc
    lo, hi = parse_instant(start), parse_instant(end)
    if lo > hi:
        raise argparse.ArgumentTypeError("la finestra finisce prima di iniziare")
    return lo, hi


def hour_prefixes(start_us: int, end_us: int) -> list[str]:
    """Prefissi degli oggetti di log per ogni ora coperta dalla finestra."""
    current = datetime.fromtimestamp(start_us / 1_000_000, timezone.utc).replace(
        minute=0, second=0, microsecond=0
    )
    end = datetime.fromtimestamp(end_us / 1_000_000, timezone.utc)
    prefixes: list[str] = []
    while current <= end:
        stamp = current.strftime("%Y_%m_%d_%H")
        prefixes += [f"{prefix}_usage_{stamp}_" for prefix in LOG_PREFIXES]
        current += timedelta(hours=1)
    return prefixes


def _row_bytes(row: dict[str, str]) -> int:
    try:
        return int(row.get("sc_bytes") or 0)
    except (TypeError, ValueError):
        return 0


def _row_time(row: dict[str, str]) -> int | None:
    try:
        return int(row.get("time_micros") or "")
    except (TypeError, ValueError):
        return None


def _identity(user_agent: str, run_id: int) -> str | None:
    snapshot = f"dcl-data-explorer-snapshot/{run_id}"
    if snapshot not in user_agent:
        return None
    return PREFLIGHT_IDENTITY if "egress-preflight" in user_agent else SNAPSHOT_IDENTITY


def _empty_bucket() -> dict[str, Any]:
    return {"rows": 0, "bytes": 0, "operations": Counter(), "buckets": Counter()}


def summarize(
    rows: Iterable[dict[str, str]],
    *,
    run_id: int,
    start_us: int,
    end_us: int,
    site_window: tuple[int, int] | None = None,
    ceiling_bytes: int | None = None,
    limit_bytes: int = DEFAULT_LIMIT_BYTES,
) -> dict[str, Any]:
    """Riepilogo dei byte reali e dell'esito P5 per la finestra indicata."""
    identities = {SNAPSHOT_IDENTITY: _empty_bucket(), PREFLIGHT_IDENTITY: _empty_bucket()}
    other_rows = 0
    unknown_rows = 0
    objects: Counter[str] = Counter()
    object_rows: Counter[str] = Counter()
    site_rows = 0
    site_bytes = 0

    for row in rows:
        moment = _row_time(row)
        if moment is None:
            continue
        if site_window is not None and site_window[0] <= moment <= site_window[1]:
            site_rows += 1
            site_bytes += _row_bytes(row)
            continue
        if not (start_us <= moment <= end_us):
            continue
        user_agent = row.get("cs_user_agent") or ""
        if "dcl-unknown" in user_agent:
            unknown_rows += 1
        identity = _identity(user_agent, run_id)
        if identity is None:
            other_rows += 1
            continue
        bucket = identities[identity]
        size = _row_bytes(row)
        bucket["rows"] += 1
        bucket["bytes"] += size
        bucket["operations"][row.get("cs_operation") or "?"] += 1
        bucket["buckets"][row.get("cs_bucket") or "?"] += 1
        name = row.get("cs_object") or "?"
        objects[name] += size
        object_rows[name] += 1

    total = sum(bucket["bytes"] for bucket in identities.values())
    result: dict[str, Any] = {
        "run_id": run_id,
        "window": {"start_us": start_us, "end_us": end_us},
        "identities": {
            name: {
                "rows": bucket["rows"],
                "bytes": bucket["bytes"],
                "operations": dict(bucket["operations"]),
                "buckets": dict(bucket["buckets"]),
            }
            for name, bucket in identities.items()
        },
        "total_bytes": total,
        "other_rows": other_rows,
        "unknown_ua_rows": unknown_rows,
        "top_objects": [
            {"object": name, "bytes": size, "rows": object_rows[name]}
            for name, size in objects.most_common(10)
        ],
    }
    if site_window is not None:
        result["site_window"] = {
            "start_us": site_window[0],
            "end_us": site_window[1],
            "rows": site_rows,
            "bytes": site_bytes,
        }
    if ceiling_bytes is not None:
        result["ceiling_bytes"] = ceiling_bytes
        result["ratio"] = round(total / ceiling_bytes, 3) if ceiling_bytes else None
    result["p5"] = p5_outcome(total, ceiling_bytes=ceiling_bytes, limit_bytes=limit_bytes)
    return result


def p5_outcome(total: int, *, ceiling_bytes: int | None, limit_bytes: int) -> str:
    """Esito P5 secondo il vocabolario della serie."""
    if total > limit_bytes:
        return "oltre-soglia"
    if ceiling_bytes is not None and total > ceiling_bytes:
        return "oltre-tetto"
    return "verde"


def fetch_rows(prefixes: Iterable[str]) -> list[dict[str, str]]:
    """Righe degli usage log per i prefissi indicati (richiede ADC)."""
    from google.cloud import storage  # noqa: PLC0415 — dipendenza operativa

    client = storage.Client()
    rows: list[dict[str, str]] = []
    for prefix in prefixes:
        for blob in client.list_blobs(BUCKET, prefix=prefix):
            text = blob.download_as_bytes().decode("utf-8", "replace")
            rows.extend(csv.DictReader(io.StringIO(text)))
    return rows


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--run-id", type=int, required=True)
    parser.add_argument("--window", type=parse_window, required=True)
    parser.add_argument("--site-window", type=parse_window, default=None)
    parser.add_argument("--preflight", default=None, help="artifact egress-preflight.json")
    parser.add_argument("--limit-bytes", type=int, default=DEFAULT_LIMIT_BYTES)
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)

    ceiling = None
    if args.preflight:
        payload = json.loads(Path(args.preflight).read_text(encoding="utf-8"))
        incremental = (payload or {}).get("incremental") or {}
        ceiling = incremental.get("bytes")
        if not isinstance(ceiling, int):
            print("! tetto incrementale non determinabile nell'artifact", file=sys.stderr)
            ceiling = None

    rows = fetch_rows(hour_prefixes(*args.window))
    report = summarize(
        rows,
        run_id=args.run_id,
        start_us=args.window[0],
        end_us=args.window[1],
        site_window=args.site_window,
        ceiling_bytes=ceiling,
        limit_bytes=args.limit_bytes,
    )

    text = json.dumps(report, ensure_ascii=False, indent=1)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    print(text)
    print(
        f"P5: {report['p5']} — {report['total_bytes'] / 1e6:.2f} MB reali"
        + (f" su tetto {ceiling / 1e6:.2f} MB" if ceiling else "")
        + f", righe dcl-unknown: {report['unknown_ua_rows']}",
        file=sys.stderr,
    )
    return 0 if report["p5"] == "verde" else 1


if __name__ == "__main__":
    sys.exit(main())
