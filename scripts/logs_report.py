#!/usr/bin/env python3
"""Consuntivo egress di una run dati dai usage log GCS (U-02, P5).

Legge gli usage log dei bucket `dataciviclab-clean` e `dataciviclab-mart`
(raccolti in `dataciviclab-logs`) e, per un `run_id` di `data.yml`, riporta i
byte **reali** separati per identità, operazione e bucket.

Regola: **se le evidenze non bastano, l'esito è `pendente`**, mai `verde`.
Sono `pendente`: un artifact con tetto non valido (ok, errori, file non
verificabili), ore di log mancanti, zero righe della run con un tetto maggiore
di zero, righe con `time_micros` o `sc_bytes` non validi, finestre sovrapposte.

Gli oggetti orari `…_usage_YYYY_MM_DD_HH_…` sono creati **dopo** la fine
dell'ora e possono contenere record dell'ora precedente: si leggono anche le
ore successive alla fine della finestra (margine dichiarato nel report), poi si
filtra su `time_micros` (istante di fine della richiesta). I record duplicati si
riconoscono da `s_request_id`.

Un'ora **senza traffico** non produce oggetti: non è un log mancante. Si
distingue guardando se un oggetto di un'ora successiva, per lo stesso bucket, è
stato consegnato; in quel caso l'assenza è «nessuna attività», altrimenti è
«non ancora consegnato» e l'esito resta `pendente`.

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
import re
import sys
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterable

BUCKET = "dataciviclab-logs"
LOG_PREFIXES = ("clean_", "mart_")
DEFAULT_LIMIT_BYTES = 1_000_000_000
EXTRA_HOURS = 1  # l'oggetto di un'ora può contenere record dell'ora precedente
SNAPSHOT_IDENTITY = "snapshot"
PREFLIGHT_IDENTITY = "preflight"
_PREFIX_HOUR = re.compile(r"(\d{4})_(\d{2})_(\d{2})_(\d{2})_")
METHOD_NOTE = (
    "La completezza richiede anche l'ora successiva alla fine della finestra: "
    "l'oggetto di un'ora contiene i record dell'ora precedente. La lettura va "
    "un'ora oltre; un'ora senza traffico si riconosce solo se esiste un oggetto "
    "di un'ora successiva per lo stesso bucket. Margine dichiarato, non garanzia."
)


def parse_instant(value: str) -> int:
    """Istante ISO (con o senza `Z`) in microsecondi UTC."""
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return int(moment.timestamp() * 1_000_000)


def parse_window(value: str) -> tuple[int, int]:
    """Finestra `inizio/fine` in microsecondi; inizio e fine inclusi."""
    try:
        start, end = value.split("/", 1)
    except ValueError as exc:
        raise argparse.ArgumentTypeError("finestra attesa come inizio/fine") from exc
    lo, hi = parse_instant(start), parse_instant(end)
    if lo > hi:
        raise argparse.ArgumentTypeError("la finestra finisce prima di iniziare")
    return lo, hi


def hour_prefixes(start_us: int, end_us: int, *, extra_hours: int = EXTRA_HOURS) -> list[str]:
    """Prefissi degli oggetti di log per ogni ora coperta, più le successive."""
    current = datetime.fromtimestamp(start_us / 1_000_000, timezone.utc).replace(
        minute=0, second=0, microsecond=0
    )
    end = datetime.fromtimestamp(end_us / 1_000_000, timezone.utc) + timedelta(hours=extra_hours)
    prefixes: list[str] = []
    while current <= end:
        stamp = current.strftime("%Y_%m_%d_%H")
        prefixes += [f"{prefix}_usage_{stamp}_" for prefix in LOG_PREFIXES]
        current += timedelta(hours=1)
    return prefixes


def _row_time(row: dict[str, str]) -> int | None:
    try:
        return int(row.get("time_micros") or "")
    except (TypeError, ValueError):
        return None


def _row_bytes(row: dict[str, str]) -> int | None:
    raw = (row.get("sc_bytes") or "").strip()
    if not raw:
        return None
    try:
        value = int(raw)
    except ValueError:
        return None
    return value if value >= 0 else None


def identity(user_agent: str, run_id: int) -> str | None:
    """Identità della run, con confine esatto: `/42` non deve valere per `/420`."""
    pattern = rf"dcl-data-explorer-snapshot/{run_id}(?=[\s,]|$)"
    match = re.search(pattern, user_agent)
    if not match:
        return None
    return PREFLIGHT_IDENTITY if user_agent[match.end() :].lstrip().startswith("egress-preflight") else SNAPSHOT_IDENTITY


def dedupe(rows: Iterable[dict[str, str]]) -> list[dict[str, str]]:
    """Una riga per `s_request_id`; le righe senza id restano."""
    seen: set[str] = set()
    out: list[dict[str, str]] = []
    for row in rows:
        request_id = (row.get("s_request_id") or "").strip()
        if request_id:
            if request_id in seen:
                continue
            seen.add(request_id)
        out.append(row)
    return out


def _hour_key(prefix: str) -> tuple[int, int, int, int] | None:
    match = _PREFIX_HOUR.search(prefix)
    return tuple(int(group) for group in match.groups()) if match else None


def _bucket_of(prefix: str) -> str:
    return prefix.split("__", 1)[0]


def completeness(expected: Iterable[str], found: Iterable[str]) -> dict[str, list[str]]:
    """Ore attese: presenti, senza attività (ora successiva consegnata) o mancanti."""
    expected_list = sorted(set(expected))
    found_list = sorted(set(found))
    found_set = set(found_list)
    found_hours = {prefix: _hour_key(prefix) for prefix in found_list}
    ok: list[str] = []
    no_activity: list[str] = []
    missing: list[str] = []
    for prefix in expected_list:
        if prefix in found_set:
            ok.append(prefix)
            continue
        key = _hour_key(prefix)
        bucket = _bucket_of(prefix)
        later = any(
            candidate != prefix
            and _bucket_of(candidate) == bucket
            and key is not None
            and candidate_key is not None
            and candidate_key > key
            for candidate, candidate_key in found_hours.items()
        )
        (no_activity if later else missing).append(prefix)
    return {"expected": expected_list, "found": found_list, "no_activity": no_activity, "missing": missing}


def valid_ceiling(payload: Any) -> tuple[int | None, str | None]:
    """Tetto incrementale valido solo se l'artifact è completo e verificato."""
    if not isinstance(payload, dict):
        return None, "artifact non leggibile"
    if payload.get("ok") is not True:
        return None, "artifact con ok diverso da true"
    errors = payload.get("errors") or []
    if errors:
        return None, f"artifact con {len(errors)} errori"
    incremental = payload.get("incremental") or {}
    if incremental.get("unknown"):
        return None, "artifact con file non verificabili (tetto parziale)"
    value = incremental.get("bytes")
    if not isinstance(value, int) or isinstance(value, bool):
        return None, "incremental.bytes non è un intero"
    return value, None


def _bucket() -> dict[str, Any]:
    return {"rows": 0, "bytes": 0, "by_operation": {}, "by_bucket": {}}


def _add(bucket: dict[str, Any], row: dict[str, str], size: int) -> None:
    bucket["rows"] += 1
    bucket["bytes"] += size
    operation = row.get("cs_operation") or "?"
    target = row.get("cs_bucket") or "?"
    bucket["by_operation"][operation] = bucket["by_operation"].get(operation, 0) + size
    bucket["by_bucket"][target] = bucket["by_bucket"].get(target, 0) + size


def summarize(
    rows: Iterable[dict[str, str]],
    *,
    run_id: int,
    start_us: int,
    end_us: int,
    site_window: tuple[int, int] | None = None,
    ceiling_bytes: int | None = None,
    ceiling_ok: bool = True,
    ceiling_reason: str | None = None,
    limit_bytes: int = DEFAULT_LIMIT_BYTES,
    expected_prefixes: Iterable[str] | None = None,
    site_expected_prefixes: Iterable[str] | None = None,
    found_prefixes: Iterable[str] | None = None,
    full_dynamic_bytes: int | None = None,
) -> dict[str, Any]:
    """Riepilogo dei byte reali e dell'esito P5, con le evidenze dichiarate."""
    if site_window is not None and start_us <= site_window[1] and site_window[0] <= end_us:
        raise ValueError("finestra dati e finestra sito si sovrappongono")

    data_rows = dedupe(rows)
    identities = {SNAPSHOT_IDENTITY: _bucket(), PREFLIGHT_IDENTITY: _bucket()}
    other = {"rows": 0, "bytes": 0, "by_user_agent": {}}
    unknown = {"rows": 0, "bytes": 0, "data_window": 0, "site_window": 0}
    invalid = {"count": 0, "time_micros": 0, "sc_bytes": 0, "examples": []}
    site = {"rows": 0, "bytes": 0, "by_user_agent": {}}
    site_unknown = 0
    objects: Counter[str] = Counter()
    object_rows: Counter[str] = Counter()

    for row in data_rows:
        moment = _row_time(row)
        size = _row_bytes(row)
        user_agent = row.get("cs_user_agent") or ""
        if moment is None:
            invalid["count"] += 1
            invalid["time_micros"] += 1
            if len(invalid["examples"]) < 5:
                invalid["examples"].append(user_agent[:120])
            continue
        in_data = start_us <= moment <= end_us
        in_site = site_window is not None and site_window[0] <= moment <= site_window[1]
        if not (in_data or in_site):
            continue
        if "dcl-unknown" in user_agent:
            unknown["rows"] += 1
            unknown["bytes"] += size or 0
            unknown["site_window" if in_site else "data_window"] += 1
            if in_site:
                site_unknown += 1
        if size is None:
            invalid["count"] += 1
            invalid["sc_bytes"] += 1
            if len(invalid["examples"]) < 5:
                invalid["examples"].append(user_agent[:120])
            continue
        if in_site:
            site["rows"] += 1
            site["bytes"] += size
            entry = site["by_user_agent"].setdefault(user_agent, {"rows": 0, "bytes": 0})
            entry["rows"] += 1
            entry["bytes"] += size
            continue
        found = identity(user_agent, run_id)
        if found is None:
            other["rows"] += 1
            other["bytes"] += size
            entry = other["by_user_agent"].setdefault(user_agent, {"rows": 0, "bytes": 0})
            entry["rows"] += 1
            entry["bytes"] += size
            continue
        _add(identities[found], row, size)
        name = row.get("cs_object") or "?"
        objects[name] += size
        object_rows[name] += 1

    total = sum(bucket["bytes"] for bucket in identities.values())
    logs = completeness(expected_prefixes or [], found_prefixes or [])
    site_logs = (
        completeness(site_expected_prefixes, found_prefixes or []) if site_expected_prefixes else None
    )

    reasons: list[str] = []
    if ceiling_bytes is None:
        reasons.append(ceiling_reason or "tetto incrementale non determinabile: nessun artifact valido")
    if not ceiling_ok:
        reasons.append(ceiling_reason or "tetto incrementale non valido")
    if not (expected_prefixes or []):
        reasons.append("prefissi attesi non indicati")
    if logs["missing"]:
        reasons.append(f"log mancanti per {len(logs['missing'])} prefissi orari")
    if site_logs and site_logs["missing"]:
        reasons.append(f"log mancanti per la finestra sito ({len(site_logs['missing'])} prefissi)")
    if ceiling_bytes is not None and ceiling_bytes > 0 and identities[SNAPSHOT_IDENTITY]["rows"] == 0:
        reasons.append("nessuna riga della run nei log, con tetto maggiore di zero")
    if invalid["count"]:
        reasons.append(f"{invalid['count']} righe con time_micros o sc_bytes non validi")

    if reasons:
        outcome = "pendente"
    elif total > limit_bytes:
        outcome = "oltre-soglia"
    elif ceiling_bytes is not None and total > ceiling_bytes:
        outcome = "oltre-tetto"
    else:
        outcome = "verde"

    result: dict[str, Any] = {
        "run_id": run_id,
        "window": {"start_us": start_us, "end_us": end_us},
        "method": {"extra_hours": EXTRA_HOURS, "note": METHOD_NOTE},
        "identities": {
            name: {
                "rows": bucket["rows"],
                "bytes": bucket["bytes"],
                "by_operation": dict(bucket["by_operation"]),
                "by_bucket": dict(bucket["by_bucket"]),
            }
            for name, bucket in identities.items()
        },
        "total_bytes": total,
        "other": {
            "rows": other["rows"],
            "bytes": other["bytes"],
            "by_user_agent": [
                {"user_agent": agent, **entry}
                for agent, entry in sorted(
                    other["by_user_agent"].items(), key=lambda item: -item[1]["bytes"]
                )
            ][:10],
        },
        "unknown": unknown,
        "invalid_rows": invalid,
        "logs": logs,
        "top_objects": [
            {"object": name, "bytes": size, "rows": object_rows[name]}
            for name, size in objects.most_common(10)
        ],
        "ceiling": {
            "incremental_bytes": ceiling_bytes,
            "limit_bytes": limit_bytes,
            "ok": ceiling_ok,
            "reason": ceiling_reason,
        },
        "full_dynamic": (
            {"bytes": full_dynamic_bytes} if full_dynamic_bytes is not None else {
                "bytes": None,
                "note": "full dinamico non determinabile nell'artifact",
            }
        ),
        "ratio_incremental": (
            round(total / ceiling_bytes, 3) if ceiling_bytes else None
        ),
        "ratio_full_dynamic": (
            round(total / full_dynamic_bytes, 3) if full_dynamic_bytes else None
        ),
        "p5": outcome,
        "p5_reasons": reasons,
    }
    if site_logs is not None:
        result["site_logs"] = site_logs
    if site_window is not None:
        result["site_window"] = {
            "start_us": site_window[0],
            "end_us": site_window[1],
            "rows": site["rows"],
            "bytes": site["bytes"],
            "unknown_rows": site_unknown,
            "by_user_agent": [
                {"user_agent": agent, **entry}
                for agent, entry in sorted(
                    site["by_user_agent"].items(), key=lambda item: -item[1]["bytes"]
                )
            ][:10],
        }
    return result


def fetch_rows(prefixes: Iterable[str]) -> tuple[list[dict[str, str]], list[str]]:
    """Righe e prefissi con almeno un oggetto (richiede ADC)."""
    from google.cloud import storage  # noqa: PLC0415 — dipendenza operativa

    client = storage.Client()
    rows: list[dict[str, str]] = []
    found: list[str] = []
    for prefix in prefixes:
        blobs = list(client.list_blobs(BUCKET, prefix=prefix))
        if blobs:
            found.append(prefix)
        for blob in blobs:
            text = blob.download_as_bytes().decode("utf-8", "replace")
            rows.extend(csv.DictReader(io.StringIO(text)))
    return rows, found


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--run-id", type=int, required=True)
    parser.add_argument("--window", type=parse_window, required=True)
    parser.add_argument("--site-window", type=parse_window, default=None)
    parser.add_argument("--preflight", default=None, help="artifact egress-preflight.json")
    parser.add_argument("--limit-bytes", type=int, default=None)
    parser.add_argument("--out", default=None)
    args = parser.parse_args(argv)

    ceiling = None
    ceiling_reason = "nessun artifact indicato"
    limit = args.limit_bytes if args.limit_bytes is not None else DEFAULT_LIMIT_BYTES
    full_dynamic = None
    if args.preflight:
        payload = json.loads(Path(args.preflight).read_text(encoding="utf-8"))
        ceiling, ceiling_reason = valid_ceiling(payload)
        artifact_limit = payload.get("limit_bytes")
        if args.limit_bytes is None and isinstance(artifact_limit, int):
            limit = artifact_limit
        full_bytes = (payload.get("full_dynamic") or {}).get("bytes")
        full_dynamic = full_bytes if isinstance(full_bytes, int) else None

    # L'oggetto di un'ora contiene i record dell'ora precedente: l'ultima parte
    # della run sta nell'ora successiva alla fine, che va richiesta e letta.
    window_prefixes = hour_prefixes(*args.window, extra_hours=1)
    read_prefixes = hour_prefixes(*args.window, extra_hours=EXTRA_HOURS + 1)
    site_prefixes: list[str] = []
    if args.site_window is not None:
        site_prefixes = hour_prefixes(*args.site_window, extra_hours=1)
        read_prefixes += hour_prefixes(*args.site_window, extra_hours=EXTRA_HOURS + 1)
    read_prefixes = sorted(set(read_prefixes))
    rows, found = fetch_rows(read_prefixes)
    report = summarize(
        rows,
        run_id=args.run_id,
        start_us=args.window[0],
        end_us=args.window[1],
        site_window=args.site_window,
        ceiling_bytes=ceiling,
        ceiling_ok=ceiling_reason is None,
        ceiling_reason=ceiling_reason,
        limit_bytes=limit,
        expected_prefixes=window_prefixes,
        site_expected_prefixes=site_prefixes or None,
        found_prefixes=found,
        full_dynamic_bytes=full_dynamic,
    )

    text = json.dumps(report, ensure_ascii=False, indent=1)
    if args.out:
        Path(args.out).write_text(text + "\n", encoding="utf-8")
    print(text)
    print(
        f"P5: {report['p5']} - {report['total_bytes'] / 1e6:.2f} MB reali"
        + (f" su tetto {ceiling / 1e6:.2f} MB" if ceiling else "")
        + (f"; motivi: {', '.join(report['p5_reasons'])}" if report["p5_reasons"] else ""),
        file=sys.stderr,
    )
    return 0 if report["p5"] == "verde" else 1


if __name__ == "__main__":
    sys.exit(main())
