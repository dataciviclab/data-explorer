"""Dati dell'Osservatorio fonti e dei contatori della homepage.

Quattro fonti pubbliche, lette via HTTP (nessun GCS):

- radar di `source-observatory`: stato di raggiungibilità di ogni fonte;
- `topic_index.json` di agent-context-builder (la stessa del catalogo): nome,
  protocollo e licenza delle fonti del registro;
- `registry.json` di `dataset-incubator`: dataset e mart registrati;
- API pubblica di GitHub: numero dei soli repository pubblici.

Ogni sezione dichiara il proprio stato (`ok` o `unavailable`) e la propria data.
Se una fonte non risponde la sezione è `unavailable`, senza valori: nessun numero
inventato, e lo snapshot non si ferma per un contatore. Fa eccezione il registro
delle fonti: senza quello il catalogo stesso non si genera, quindi l'errore passa.
Le note interne del registro non si copiano: restano fuori dal sito.
"""
from __future__ import annotations

import os
import re
import sys
from collections.abc import Callable
from datetime import date

ORG = "dataciviclab"
RADAR_URL = f"https://raw.githubusercontent.com/{ORG}/source-observatory/main/data/radar/radar_summary.json"
REGISTRY_URL = f"https://raw.githubusercontent.com/{ORG}/dataset-incubator/main/registry/registry.json"
ORG_API_URL = f"https://api.github.com/orgs/{ORG}"
# Le sole risorse lette da `fetch_public` (il pre-flight P5 le congela).
PUBLIC_URLS = (RADAR_URL, REGISTRY_URL, ORG_API_URL)
STATUSES = ("GREEN", "YELLOW", "RED")
# L'id diventa un segmento di URL (`/osservatori/<id>`).
SAFE_ID = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
UNAVAILABLE = {"status": "unavailable"}


def _day(value: object) -> str:
    """`AAAA-MM-GG` di una data ISO; errore se non è una data."""
    return date.fromisoformat(str(value)[:10]).isoformat()


def _count(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise ValueError(f"conteggio non valido: {value!r}")
    return value


def radar_section(doc: dict) -> tuple[dict, dict[str, dict]]:
    """Testata del radar e stato per fonte. I conteggi si ricavano dalle fonti."""
    by_id: dict[str, dict] = {}
    for src in doc["sources"]:
        if src["status"] not in STATUSES:
            raise ValueError(f"radar: stato sconosciuto {src['status']!r} ({src['id']})")
        by_id[src["id"]] = {
            "status": src["status"],
            "protocol": src.get("protocol") or None,
            "http_code": src.get("http_code") if str(src.get("http_code") or "").isdigit() else None,
            "note": " ".join(str(src.get("note") or "").split()) or None,
            "red_streak": src.get("red_streak") or None,
        }
    if not by_id:
        raise ValueError("radar: nessuna fonte")
    return {"status": "ok", "probe_date": _day(doc["probe_date"])}, by_id


def registry_section(doc: dict) -> dict:
    datasets, marts = doc["datasets"], doc["marts"]
    return {"status": "ok", "datasets": _count(len(datasets)), "marts": _count(len(marts)), "updated_at": _day(doc["updated_at"])}


def repositories_section(doc: dict, today: date) -> dict:
    # Solo `public_repos`: il totale con i privati non si legge e non si pubblica.
    return {"status": "ok", "public": _count(doc["public_repos"]), "read_at": today.isoformat()}


def licence(meta: dict) -> dict:
    """Licenza dichiarata dalla fonte; senza dichiarazione piena resta da verificare."""
    declared = meta.get("license_status") == "declared" and bool(meta.get("license_title"))
    return {
        "declared": declared,
        "title": meta.get("license_title") if declared else None,
        "url": meta.get("license_url") if declared else None,
    }


def _section(label: str, build: Callable[[], object], fallback: object) -> object:
    try:
        return build()
    except Exception as error:  # noqa: BLE001 — qualsiasi guasto della fonte vale «non disponibile»
        print(f"osservatorio: {label} non disponibile ({type(error).__name__}: {error})", file=sys.stderr)
        return fallback


def build_observatory(topic_index: dict, fetch: Callable[[str], dict], today: date) -> dict:
    """Documento dell'Osservatorio. `fetch(url)` restituisce il JSON o solleva."""
    radar, probes = _section("radar", lambda: radar_section(fetch(RADAR_URL)), (dict(UNAVAILABLE), {}))
    registry = topic_index["sources"]
    sources = []
    for sid in sorted(set(registry) | set(probes)):
        if not SAFE_ID.match(sid):
            print(f"osservatorio: id fonte non pubblicabile, saltato: {sid!r}", file=sys.stderr)
            continue
        meta = registry.get(sid) or {}
        probe = probes.get(sid) or {}
        sources.append({
            "id": sid,
            "name": meta.get("name") or sid,
            "protocol": meta.get("protocol") or probe.get("protocol"),
            "url": meta.get("portal_url") or meta.get("base_url"),
            "licence": licence(meta),
            # `None`: fonte non rilevata dal radar (o radar non disponibile).
            "status": probe.get("status"),
            "http_code": probe.get("http_code"),
            "note": probe.get("note"),
            "red_streak": probe.get("red_streak"),
        })
    return {
        "radar": radar,
        "registry": _section("registro dataset-incubator", lambda: registry_section(fetch(REGISTRY_URL)), dict(UNAVAILABLE)),
        "repositories": _section("repository GitHub", lambda: repositories_section(fetch(ORG_API_URL), today), dict(UNAVAILABLE)),
        "sources": sources,
    }


def fetch_public(url: str) -> dict:
    """GET JSON. Il token della run serve solo al limite di richieste dell'API."""
    import requests  # noqa: PLC0415

    headers = {"Accept": "application/json"}
    token = os.environ.get("GITHUB_TOKEN")
    if token and url.startswith("https://api.github.com/"):
        headers["Authorization"] = f"Bearer {token}"
    response = requests.get(url, timeout=20, headers=headers)
    response.raise_for_status()
    return response.json()
