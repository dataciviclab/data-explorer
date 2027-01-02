"""Test di src/data/_osservatorio.py: sezioni, ripieghi espliciti e dati esclusi."""

import importlib.util
import json
from datetime import date
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("osservatorio", Path(__file__).parents[1] / "src/data/_osservatorio.py")
obs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(obs)

TODAY = date(2027, 1, 2)
TOPIC = {"sources": {
    "alfa": {"name": "Alfa", "protocol": "ckan", "portal_url": "https://alfa.example.it", "license_status": "declared",
             "license_title": "CC BY 4.0", "license_url": "https://example.org/l", "notes": "nota interna"},
    "beta": {"name": "Beta", "protocol": "html", "license_status": "mixed", "license_title": "Varie"},
    "Non Valido": {"name": "x"},
}}
RADAR = {"probe_date": "2027-01-01", "total": 99, "sources": [
    {"id": "alfa", "status": "GREEN", "protocol": "ckan", "http_code": "200", "note": ""},
    {"id": "gamma", "status": "RED", "protocol": "sdmx", "http_code": "timeout", "note": "non\n  risponde", "red_streak": 5},
]}
REGISTRY = {"datasets": [1, 2], "marts": [1, 2, 3], "updated_at": "2026-12-30T10:00:00Z"}
ORG = {"public_repos": 57, "total_private_repos": 9, "owned_private_repos": 9}


def fetcher(**overrides):
    docs = {obs.RADAR_URL: RADAR, obs.REGISTRY_URL: REGISTRY, obs.ORG_API_URL: ORG} | overrides.get("docs", {})

    def fetch(url):
        if url in overrides.get("down", ()):
            raise OSError("fonte irraggiungibile")
        return docs[url]
    return fetch


def test_documento_completo():
    doc = obs.build_observatory(TOPIC, fetcher(), TODAY)
    assert doc["radar"] == {"status": "ok", "probe_date": "2027-01-01"}
    assert doc["registry"] == {"status": "ok", "datasets": 2, "marts": 3, "updated_at": "2026-12-30"}
    assert doc["repositories"] == {"status": "ok", "public": 57, "read_at": "2027-01-02"}
    assert [s["id"] for s in doc["sources"]] == ["alfa", "beta", "gamma"]
    alfa, beta, gamma = doc["sources"]
    assert alfa["licence"] == {"declared": True, "title": "CC BY 4.0", "url": "https://example.org/l"}
    assert beta["status"] is None
    assert beta["licence"] == {"declared": False, "title": None, "url": None}
    assert (gamma["http_code"], gamma["note"], gamma["red_streak"]) == (None, "non risponde", 5)


def test_niente_repository_privati_ne_note_del_registro():
    text = json.dumps(obs.build_observatory(TOPIC, fetcher(), TODAY))
    assert "private" not in text
    assert "nota interna" not in text


@pytest.mark.parametrize(("url", "section"), [
    (obs.RADAR_URL, "radar"), (obs.REGISTRY_URL, "registry"), (obs.ORG_API_URL, "repositories"),
])
def test_fonte_irraggiungibile_senza_numeri(url, section):
    doc = obs.build_observatory(TOPIC, fetcher(down=(url,)), TODAY)
    assert doc[section] == {"status": "unavailable"}
    others = {"radar", "registry", "repositories"} - {section}
    assert all(doc[o]["status"] == "ok" for o in others)
    assert {"alfa", "beta"} <= {s["id"] for s in doc["sources"]}


@pytest.mark.parametrize("radar", [
    {"probe_date": "ieri", "sources": RADAR["sources"]},
    {"probe_date": "2027-01-01", "sources": []},
    {"probe_date": "2027-01-01", "sources": [{"id": "alfa", "status": "BLU"}]},
])
def test_radar_malformato_non_disponibile(radar):
    doc = obs.build_observatory(TOPIC, fetcher(docs={obs.RADAR_URL: radar}), TODAY)
    assert doc["radar"] == {"status": "unavailable"}
    assert all(s["status"] is None for s in doc["sources"])


def test_senza_registro_delle_fonti_l_errore_passa():
    with pytest.raises(KeyError):
        obs.build_observatory({}, fetcher(), TODAY)


def test_token_solo_verso_l_api_di_github(monkeypatch):
    import requests
    seen = {}

    class Response:
        def raise_for_status(self): ...
        def json(self): return {}

    monkeypatch.setattr(requests, "get", lambda url, **kw: seen.update({url: kw["headers"]}) or Response())
    monkeypatch.setenv("GITHUB_TOKEN", "prova")
    obs.fetch_public(obs.RADAR_URL)
    obs.fetch_public(obs.ORG_API_URL)
    assert "Authorization" not in seen[obs.RADAR_URL]
    assert seen[obs.ORG_API_URL]["Authorization"] == "Bearer prova"


def _record(public):
    from scripts import egress_preflight as ep
    return ep.record("osservatorio", {"acb": TOPIC, "repos": {}, "public": public})


def test_preflight_con_metadati_congelati_nessun_gcs():
    docs = {obs.RADAR_URL: RADAR, obs.REGISTRY_URL: REGISTRY, obs.ORG_API_URL: ORG}
    assert set(docs) == set(obs.PUBLIC_URLS)
    expected = {"urls": [], "complete": True, "violation": False, "error": None}
    assert _record(docs) == expected
    # Fonte irraggiungibile al processo padre: la run dati non si ferma.
    assert _record(dict.fromkeys(docs)) == expected


def test_preflight_indirizzo_non_previsto_resta_una_violazione():
    assert _record({obs.RADAR_URL: RADAR})["violation"] is True
