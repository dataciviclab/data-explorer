"""Test di scripts/egress_preflight.py — pre-flight del traffico GCS (U-02, P5).

Tutto offline: registry, elenco dei mart, HEAD e registrazione dei loader sono
sostituiti da fixture. Nessuna richiesta di rete, nessun dato scaricato.
"""

from __future__ import annotations

import json
import os
import sys
import types
import urllib.error
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts import egress_preflight as ep  # noqa: E402


@pytest.fixture(autouse=True)
def _client_name(monkeypatch):
    """Il pre-flight richiede un DCL_CLIENT_NAME valido (accordo con Gabri)."""
    monkeypatch.setenv("DCL_CLIENT_NAME", "dcl-data-explorer-test/0")

GB = 1_000_000_000
U = "https://storage.googleapis.com/"


def url(name: str) -> str:
    return f"{U}dataciviclab-clean/{name}.parquet"


DATASETS = [
    {"slug": "camera_voti", "url_slug": "camera-voti", "mart_refs": ["camera_voti__mart_sintesi"],
     "location": {"path": "gs://dataciviclab-clean/op/camera_voti/2026/camera_voti_2026_clean.parquet"},
     "partitions": {"2026": 1}},
    {"slug": "anac_bandi_gara", "url_slug": "anac-bandi-gara", "mart_refs": ["anac_bandi_gara__mart_annuale"],
     "location": {"path": "gs://dataciviclab-clean/ap/anac_bandi_gara/*/anac_bandi_gara_*_clean.parquet"},
     "partitions": {"2024": 1, "2025": 1}},
]


# ── Registrazione dei file letti ────────────────────────────────────────────


def test_la_connessione_registra_i_parquet_e_non_legge_dati():
    seen: set[str] = set()
    con = ep._RecordingConnection(seen)
    rel = con.sql(f"SELECT * FROM read_parquet(['{url('a')}', 'gs://dataciviclab-mart/x/m.parquet'], union_by_name = true)")
    con.execute(f"SELECT 1 FROM read_parquet('{url('b')}') WHERE x = 'y'")
    assert rel.fetchall() == [] and rel.fetchone() is None and rel.description == []
    assert seen == {url("a"), url("b"), f"{U}dataciviclab-mart/x/m.parquet"}



# ── Registrazione offline: l'incidente del 06/12 e le sue varianti ──────────
#
# Il 06/12 una verifica locale aveva importato `_util` (che lega
# `safe_connect` all'import) prima di sostituire la connessione: nove loader
# basati su `load_dataset` hanno interrogato parquet GCS con la connessione
# vera, e tre l'hanno aperta su URL con glob (rifiutati da DuckDB). Questi test riproducono
# quella condizione e le sue varianti, e verificano che la registrazione fallisca
# prima di qualsiasi accesso remoto. Girano anche con la rete tolta
# all'ambiente (`unshare -rn`).

BDAP = "gs://dataciviclab-clean/bilancio-pubblico/bdap_entrate_stato/2025/bdap_entrate_stato_2025_clean.parquet"
FROZEN = {
    "acb": {
        "generated_at": "2026-12-06T06:07:19",
        "datasets": {"bilancio": [{
            "slug": "bdap_entrate_stato", "url_slug": "bdap-entrate-stato", "registry_source": "dataset-incubator",
            "location": {"type": "gcs", "path": BDAP, "multi_file": False}, "partitions": {"2025": 1},
        }]},
    },
    "repos": {},
}


def write_loader(tmp_path: Path, name: str, body: str) -> Path:
    path = tmp_path / f"{name}.json.py"
    path.write_text(body, encoding="utf-8")
    return path


def test_incidente_util_gia_importato_e_load_dataset():
    """La condizione esatta dell'incidente: `_util` caricato prima, loader reale
    `bdap-entrate` che passa da `load_dataset`. Si registra, non si legge."""
    pytest.importorskip("lab_connectors.duckdb")
    sys.path.insert(0, str(ROOT / "src" / "data"))
    import _util  # noqa: F401 — import anticipato, come nella verifica del 06/12

    real = _util.safe_connect
    result = ep.record("bdap-entrate", FROZEN)
    assert result == {"urls": [ep.to_https(BDAP)], "complete": True, "violation": False, "error": None}
    assert _util.safe_connect is real, "sostituzioni ripristinate all'uscita"


def test_connessioni_duckdb_preesistenti_vengono_chiuse(tmp_path):
    duckdb = pytest.importorskip("duckdb")
    held = types.ModuleType("_connessioni_preesistenti")
    held.CON = duckdb.connect()

    def make():
        hidden = duckdb.connect()
        return lambda: hidden.sql(f"SELECT * FROM read_parquet('{url('chiusura')}')")

    held.QUERY = make()
    sys.modules[held.__name__] = held
    try:
        globale = write_loader(tmp_path, "globale", (
            "import _connessioni_preesistenti as m\n"
            f"m.CON.sql(\"SELECT * FROM read_parquet('{url('globale')}')\")\n"))
        chiusura = write_loader(tmp_path, "chiusura", "import _connessioni_preesistenti as m\nm.QUERY()\n")
        for path in (globale, chiusura):
            result = ep.record(path.stem, FROZEN, loader_path=path)
            assert result["complete"] is False and result["violation"] is True
            assert "closed" in result["error"].lower(), result["error"]
            assert result["urls"] == []
    finally:
        sys.modules.pop(held.__name__, None)


def test_alias_di_safe_connect_e_di_duckdb_connect(tmp_path):
    pytest.importorskip("lab_connectors.duckdb")
    alias = types.ModuleType("_alias_preimportati")
    exec("from lab_connectors.duckdb import safe_connect as sc\nfrom duckdb import connect as dc\n", alias.__dict__)
    sys.modules[alias.__name__] = alias
    try:
        via_sc = write_loader(tmp_path, "via-sc", (
            "import _alias_preimportati as m\n"
            "with m.sc() as con:\n"
            f"    con.sql(\"SELECT * FROM read_parquet('{url('alias')}')\").fetchall()\n"))
        via_dc = write_loader(tmp_path, "via-dc", (
            "import _alias_preimportati as m\n"
            f"m.dc().sql(\"SELECT * FROM read_parquet('{url('diretto')}')\")\n"))
        assert ep.record("via-sc", FROZEN, loader_path=via_sc) == {
            "urls": [url("alias")], "complete": True, "violation": False, "error": None}
        result = ep.record("via-dc", FROZEN, loader_path=via_dc)
        assert result["complete"] is False and result["violation"] is True and ep.BLOCKED in result["error"]
    finally:
        sys.modules.pop(alias.__name__, None)


@pytest.mark.parametrize("body", [
    "import urllib.request\nurllib.request.urlopen(urllib.request.Request('https://storage.googleapis.com/x', method='HEAD'))\n",
    "import urllib.request\nurllib.request.urlopen('https://storage.googleapis.com/x')\n",
    "import requests\nrequests.get('https://storage.googleapis.com/x', timeout=5)\n",
    "import requests\nrequests.head('https://storage.googleapis.com/x', timeout=5)\n",
    "import socket\nsocket.create_connection(('storage.googleapis.com', 443), timeout=5)\n",
    "import socket\ns = socket.socket()\ns.connect(('142.250.0.1', 443))\n",
    "import http.client\nc = http.client.HTTPSConnection('storage.googleapis.com', timeout=5)\nc.request('GET', '/x')\n",
])
def test_ogni_tentativo_di_rete_fallisce_prima_di_partire(tmp_path, body):
    pytest.importorskip("lab_connectors.duckdb")
    path = write_loader(tmp_path, "rete", body)
    result = ep.record("rete", FROZEN, loader_path=path)
    assert result["complete"] is False and result["violation"] is True
    assert ep.BLOCKED in result["error"], result["error"]


def test_registry_non_congelato_non_si_scarica(tmp_path):
    pytest.importorskip("lab_connectors.duckdb")
    path = write_loader(tmp_path, "mart", (
        "import sys\nsys.path.insert(0, 'src/data')\nfrom _views import mart_rows\n"
        "mart_rows('bdap_entrate_stato__mart_annuale')\n"))
    result = ep.record("mart", FROZEN, loader_path=path)
    assert result["complete"] is False and result["violation"] is True
    assert "non congelato" in result["error"]


def test_la_guardia_si_toglie_all_uscita(tmp_path):
    pytest.importorskip("lab_connectors.duckdb")
    import socket

    import duckdb
    import lab_connectors.duckdb as duckdb_connectors

    before = (socket.getaddrinfo, socket.socket.connect, duckdb.connect, duckdb_connectors.safe_connect)
    ep.record("vuoto", FROZEN, loader_path=write_loader(tmp_path, "vuoto", "x = 1\n"))
    assert (socket.getaddrinfo, socket.socket.connect, duckdb.connect, duckdb_connectors.safe_connect) == before


def test_i_glob_si_espandono_solo_nella_fase_operativa():
    calls = []

    def lister(u):
        calls.append(u)
        return [u.replace("*", "2024"), u.replace("*", "2025")]

    out = ep.expand([url("a"), f"{U}dataciviclab-clean/x/*/f_*.parquet"], lister=lister)
    assert out[url("a")] == [url("a")]
    assert out[f"{U}dataciviclab-clean/x/*/f_*.parquet"] == [f"{U}dataciviclab-clean/x/2024/f_2024.parquet",
                                                           f"{U}dataciviclab-clean/x/2025/f_2025.parquet"]
    assert calls == [f"{U}dataciviclab-clean/x/*/f_*.parquet"]


# ── Revisione di Matteo: violazioni sempre bloccanti, chiusure, isolamento OS ─


def test_violazione_catturata_dal_loader_resta_bloccante(tmp_path):
    """Un loader che inghiotte l'eccezione (come `_util.get_location`) non la nasconde."""
    pytest.importorskip("lab_connectors.duckdb")
    path = write_loader(tmp_path, "inghiotte", (
        "import urllib.request\n"
        "try:\n"
        "    urllib.request.urlopen('https://storage.googleapis.com/x')\n"
        "except Exception:\n"
        "    pass\n"))
    result = ep.record("inghiotte", FROZEN, loader_path=path)
    assert result["violation"] is True and result["complete"] is False
    assert result["violations"] == [ep.BLOCKED]


class _Unclosable:
    def close(self):
        raise RuntimeError("busy")

    def execute(self, query):
        return None


class _StillOpen:
    def close(self):
        return None

    def execute(self, query):
        return [(1,)]


@pytest.mark.parametrize(("connection", "expected"), [
    (_Unclosable(), "non chiudibile"),
    (_StillOpen(), "ancora usabile"),
])
def test_chiusura_non_riuscita_di_una_connessione_e_bloccante(tmp_path, connection, expected):
    pytest.importorskip("lab_connectors.duckdb")
    path = write_loader(tmp_path, "vuoto", "x = 1\n")
    result = ep.record("vuoto", FROZEN, loader_path=path, connections=lambda duckdb: [connection])
    assert result["violation"] is True and result["complete"] is False
    assert expected in result["error"]


def test_una_violazione_ferma_il_preflight_senza_stima_conservativa():
    recorded = {
        "voti-deputati": {"urls": [url("voti")], "complete": True, "violation": False, "error": None},
        "bdap-entrate": {"urls": [], "complete": False, "violation": True, "error": "pre-flight P5: accesso remoto vietato"},
    }
    result = ep.preflight(
        ["voti-deputati", "bdap-entrate"], list(recorded), cards_base=None, cards_full=False, cards_only=[],
        recorder=lambda names: recorded, head=lambda u: 1, cards_planner=lambda *a, **k: {},
        mart_lister=lambda m: [], datasets=DATASETS,
    )
    assert result["ok"] is False
    assert result["errors"] == ["isolamento della registrazione violato: bdap-entrate: pre-flight P5: accesso remoto vietato"]
    assert result["conservative_estimates"] == [] and result["incremental"]["bytes"] == 0


def test_senza_isolamento_del_sistema_operativo_il_preflight_si_ferma():
    def no_isolation(names):
        raise ep.IsolationUnavailable("nessun isolamento di rete verificato")

    result = ep.preflight(["voti-deputati"], ["voti-deputati"], cards_base=None, cards_full=False, cards_only=[],
                          recorder=no_isolation, head=lambda u: 1, cards_planner=lambda *a, **k: {},
                          mart_lister=lambda m: [], datasets=DATASETS)
    assert result["ok"] is False
    assert result["errors"] == ["isolamento della registrazione violato: nessun isolamento di rete verificato"]


@pytest.mark.skipif(not Path("/proc/net/dev").exists(), reason="isolamento di rete solo su Linux")
def test_isolation_prefix_usa_il_primo_prefisso_verificato_e_altrimenti_si_ferma():
    outcomes = {"a": "NON ISOLATO interfacce=['eth0'] dns=True", "b": "ISOLATO"}
    assert ep.isolation_prefix([["a"], ["b"]], probe=lambda p: outcomes[p[0]]) == ["b"]
    with pytest.raises(ep.IsolationUnavailable, match="nessun isolamento di rete verificato"):
        ep.isolation_prefix([["a"]], probe=lambda p: outcomes[p[0]])


def test_fuori_da_linux_il_preflight_non_si_esegue(monkeypatch):
    monkeypatch.setattr(ep.os, "name", "nt")
    with pytest.raises(ep.IsolationUnavailable, match="solo su Linux"):
        ep.isolation_prefix()


@pytest.mark.skipif(os.environ.get("GITHUB_ACTIONS") != "true", reason="verifica del runner GitHub")
def test_sul_runner_github_l_isolamento_di_rete_e_disponibile():
    """Sul runner il pre-flight deve poter isolare la registrazione: se nessun
    prefisso isola, il job dati si fermerebbe. La sonda non usa la rete: legge
    /proc/net/dev e prova una risoluzione DNS dentro il namespace vuoto."""
    prefix = ep.isolation_prefix()
    assert prefix[0] in ("unshare", "sudo")


def _real_isolation():
    try:
        return ep.isolation_prefix()
    except ep.IsolationUnavailable:
        return None


@pytest.mark.skipif(not Path("/proc/net/dev").exists() or _real_isolation() is None,
                    reason="namespace di rete non disponibile in questo ambiente")
def test_sottoprocesso_di_registrazione_isolato_dal_sistema_operativo(tmp_path):
    """Il socket di basso livello (`_socket`) aggira le sostituzioni Python:
    lo ferma solo l'isolamento del sistema operativo, e resta una violazione."""
    pytest.importorskip("lab_connectors.duckdb")
    raw = write_loader(tmp_path, "socket-grezzo", (
        "import _socket\n"
        "s = _socket.socket(_socket.AF_INET, _socket.SOCK_STREAM)\n"
        "s.settimeout(3)\n"
        "s.connect(('192.0.2.1', 443))\n"))
    ok = write_loader(tmp_path, "registra", (
        "from lab_connectors.duckdb import safe_connect\n"
        "with safe_connect() as con:\n"
        f"    con.sql(\"SELECT * FROM read_parquet('{url('isolato')}')\").fetchall()\n"))
    results = ep.record_loaders(["socket-grezzo", "registra"], FROZEN, workers=2,
                                loader_paths={"socket-grezzo": raw, "registra": ok})
    assert results["socket-grezzo"]["violation"] is True
    assert "isolamento" in results["socket-grezzo"]["error"] or "Network is unreachable" in results["socket-grezzo"]["error"]
    assert results["registra"] == {"urls": [url("isolato")], "complete": True, "violation": False, "error": None}


# ── Coppie loader-file e stima conservativa ─────────────────────────────────


def test_loader_interrotto_stima_conservativa_su_dataset_e_mart_citati(monkeypatch):
    monkeypatch.setattr(ep, "mart_files", lambda mart: [f"{U}dataciviclab-mart/{mart}.parquet"])
    recorded = {
        "voti-deputati": {"urls": [url("op/camera_voti/2026/camera_voti_2026_clean")], "complete": False, "error": "IndexError"},
        "catalog": {"urls": [], "complete": True, "error": None},
    }
    texts = {"voti-deputati": 'from _views import dataset_years\nanni = dataset_years("camera_voti")', "catalog": ""}
    estimate = ep.loader_pairs(recorded, DATASETS, texts)
    assert estimate.pairs["loader:voti-deputati"] == [
        f"{U}dataciviclab-clean/op/camera_voti/2026/camera_voti_2026_clean.parquet",
        f"{U}dataciviclab-mart/camera_voti__mart_sintesi.parquet",
    ]
    assert estimate.pairs["loader:catalog"] == []
    assert estimate.conservative == ["voti-deputati (IndexError)"]


def test_dataset_multi_file_conta_ogni_partizione():
    # Solo le partizioni dichiarate: il glob grezzo non si rimanda alla listing.
    assert ep.dataset_files(DATASETS[1]) == [
        f"{U}dataciviclab-clean/ap/anac_bandi_gara/2024/anac_bandi_gara_2024_clean.parquet",
        f"{U}dataciviclab-clean/ap/anac_bandi_gara/2025/anac_bandi_gara_2025_clean.parquet",
    ]


# ── Somma per coppia, soglia, fail-closed ───────────────────────────────────


def test_lo_stesso_file_letto_da_due_loader_conta_due_volte():
    known = {url("a"): 300, url("b"): 100}
    result = ep.evaluate({"loader:x": [url("a")], "loader:y": [url("a"), url("b")]}, {}, known,
                         limit=GB, conservative=[])
    assert result["incremental"]["bytes"] == 700
    assert result["incremental"]["pairs"] == 3
    assert result["ok"] is True and result["p5"] == "pendente"


def test_oltre_la_soglia_la_run_si_ferma():
    result = ep.evaluate({"loader:x": [url("a")]}, {}, {url("a"): GB + 1}, limit=GB, conservative=[])
    assert result["ok"] is False
    assert result["errors"] == ["tetto incrementale 1.000 GB oltre la soglia 1.000 GB"]


def test_dimensione_non_verificabile_e_fail_closed_ma_il_404_no():
    result = ep.evaluate({"loader:x": [url("a"), url("assente")]}, {}, {url("a"): None, url("assente"): 0},
                         limit=GB, conservative=[])
    assert result["ok"] is False
    assert result["errors"] == ["dimensione non verificabile per 1 file della run (fail-closed)"]
    assert result["incremental"]["missing"] == [url("assente")]
    ok = ep.evaluate({"loader:x": [url("assente")]}, {}, {url("assente"): 0}, limit=GB, conservative=[])
    assert ok["ok"] is True and ok["incremental"]["missing"] == [url("assente")]


def test_il_full_dinamico_non_entra_nella_guardia():
    known = {url("a"): 10, url("grande"): 5 * GB}
    result = ep.evaluate({"loader:x": [url("a")]}, {"loader:x": [url("a")], "loader:y": [url("grande")]}, known,
                         limit=GB, conservative=[])
    assert result["ok"] is True
    assert result["full_dynamic"]["bytes"] == 5 * GB + 10


# ── Orchestrazione ──────────────────────────────────────────────────────────


def _preflight(invalidated, *, planned=None, head=None, limit=GB):
    recorded = {
        "voti-deputati": {"urls": [url("voti")], "complete": True, "error": None},
        "attivita-aula": {"urls": [url("voti"), url("interventi")], "complete": True, "error": None},
        "anac-bandi-gara": {"urls": [f"{U}dataciviclab-mart/anac.parquet"], "complete": True, "error": None},
        "catalog": {"urls": [], "complete": True, "error": None},
    }
    every = {"anac-bandi-gara": ["anac_bandi_gara__mart_annuale"], "entrate-stato": ["entrate__mart"]}

    def planner(base, *, full, only):
        return every if full else (planned or {})

    sizes = {url("voti"): 40_000_000, url("interventi"): 1_000_000,
             f"{U}dataciviclab-mart/anac.parquet": 2_000, f"{U}dataciviclab-mart/anac_bandi_gara__mart_annuale.parquet": 3_000,
             f"{U}dataciviclab-mart/entrate__mart.parquet": 4_000}
    return ep.preflight(
        invalidated, list(recorded), cards_base=None, cards_full=False, cards_only=[], limit=limit,
        recorder=lambda names: {n: recorded[n] for n in names},
        head=head or sizes.get, cards_planner=planner,
        mart_lister=lambda mart: [f"{U}dataciviclab-mart/{mart}.parquet"], datasets=DATASETS,
    )


def test_solo_i_loader_invalidati_e_le_schede_da_rigenerare_nel_tetto_incrementale():
    result = _preflight(["voti-deputati", "catalog"], planned={"anac-bandi-gara": ["anac_bandi_gara__mart_annuale"]})
    names = [c["name"] for c in result["incremental"]["consumers"]]
    assert sorted(names) == ["loader:catalog", "loader:voti-deputati", "scheda:anac-bandi-gara"]
    assert result["incremental"]["bytes"] == 40_000_000 + 3_000
    # Full dinamico: tutti i loader e tutte le schede, per coppia (voti letto due volte).
    assert result["full_dynamic"]["bytes"] == 40_000_000 * 2 + 1_000_000 + 2_000 + 3_000 + 4_000
    assert result["full_dynamic"]["consumers"] == 6


def test_guardia_sul_tetto_incrementale():
    result = _preflight(["voti-deputati", "attivita-aula"], limit=50_000_000)
    assert result["ok"] is False
    assert result["incremental"]["bytes"] == 81_000_000


def test_head_non_verificabile_ferma_la_run():
    result = _preflight(["voti-deputati"], head=lambda u: None)
    assert result["ok"] is False and result["incremental"]["unknown"] == [url("voti")]


# ── HEAD ────────────────────────────────────────────────────────────────────


class _Response:
    def __init__(self, length):
        self.headers = {"Content-Length": length} if length is not None else {}

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


def test_head_size_legge_content_length_con_lo_user_agent_del_job(monkeypatch):
    seen = {}

    def fake_urlopen(request, timeout):
        seen["agent"] = request.get_header("User-agent")
        seen["method"] = request.get_method()
        return _Response("1234")

    monkeypatch.setenv("DCL_CLIENT_NAME", "dcl-data-explorer-snapshot/42")
    monkeypatch.setattr(ep.urllib.request, "urlopen", fake_urlopen)
    assert ep.head_size(url("a")) == 1234
    assert seen == {"agent": "dcl-data-explorer-snapshot/42 egress-preflight", "method": "HEAD"}


@pytest.mark.parametrize(("error", "expected"), [
    (urllib.error.HTTPError("u", 404, "not found", {}, None), 0),
    (urllib.error.HTTPError("u", 503, "busy", {}, None), None),
    (urllib.error.URLError("rete"), None),
])
def test_head_size_404_e_errori(monkeypatch, error, expected):
    def fake_urlopen(request, timeout):
        raise error

    monkeypatch.setattr(ep.urllib.request, "urlopen", fake_urlopen)
    assert ep.head_size(url("a")) == expected


def test_head_size_senza_content_length_non_e_verificabile(monkeypatch):
    monkeypatch.setattr(ep.urllib.request, "urlopen", lambda request, timeout: _Response(None))
    assert ep.head_size(url("a")) is None


# ── Uscite ──────────────────────────────────────────────────────────────────


def test_riepilogo_e_file_json(tmp_path, monkeypatch):
    summary = tmp_path / "summary.md"
    monkeypatch.setenv("GITHUB_STEP_SUMMARY", str(summary))
    result = _preflight(["voti-deputati"])
    out = tmp_path / "egress-preflight.json"
    ep.write_outputs(result, out)
    assert json.loads(out.read_text(encoding="utf-8"))["p5"] == "pendente"
    text = summary.read_text(encoding="utf-8")
    assert "Esito: **verde**; consuntivo P5: **pendente**" in text
    assert "Tetto incrementale: **40.0 MB** su 1 coppie loader-file (soglia provvisoria 1.0 GB)" in text
    assert "| loader:voti-deputati | 40.0 | 1 |" in text


def test_snapshot_build_chiama_il_preflight_prima_dei_loader():
    text = (ROOT / "scripts" / "snapshot.py").read_text(encoding="utf-8")
    assert text.index("egress_preflight.preflight(") < text.index("prefetch.main([")
    assert 'if not preflight["ok"]:\n        return 1' in text


# ── Copertura della stima conservativa (rilievo di Gabri) ───────────────────
#
# Registrando senza rete, sette loader reali si fermano sui risultati vuoti
# prima della fine. Per loro il tetto è la stima conservativa: questi test
# dimostrano che la stima copre tutti i file che il loader può leggere, e che
# senza dimostrazione il pre-flight si ferma.

INTERROTTI = (
    "chi-cattura-la-crescita-dentro-settori", "cinque-per-mille", "elezioni-comunali", "fts-eu-grants",
    "pnrr-gare", "pnrr-pagamenti", "pnrr-progetti",
)


def _clean(slug, years=None, prefix="test"):
    if years:
        path = f"gs://dataciviclab-clean/{prefix}/{slug}/*/{slug}_*_clean.parquet"
        partitions = {str(y): 1 for y in years}
        multi = True
    else:
        path = f"gs://dataciviclab-clean/{prefix}/{slug}/2026/{slug}_2026_clean.parquet"
        partitions = {"2026": 1}
        multi = False
    return {"slug": slug, "url_slug": slug.replace("_", "-"), "registry_source": "dataset-incubator",
            "period": {"start": min(years or [2026]), "end": max(years or [2026])},
            "location": {"type": "gcs", "path": path, "multi_file": multi}, "partitions": partitions,
            "mart_refs": []}


def _registry_interrotti():
    sbs = _clean("istat_sbs_imprese", [2023, 2024])
    sbs["mart_refs"] = ["istat_sbs_imprese__mart_sbs_size", "istat_sbs_imprese__mart_sbs_distribuzione"]
    pnrr_marts = {
        "pnrr_gare": ["pnrr_gare__mart_sintesi", "pnrr_gare__mart_serie_anno",
                      "pnrr_gare__mart_submisura", "pnrr_gare__mart_procedura"],
        "pnrr_pagamenti": ["pnrr_pagamenti__mart_sintesi", "pnrr_pagamenti__mart_submisura",
                           "pnrr_pagamenti__mart_composizione_fonte"],
        "pnrr_progetti": ["pnrr_progetti__mart_sintesi", "pnrr_progetti__mart_stato_avanzamento",
                          "pnrr_progetti__mart_missione", "pnrr_progetti__mart_composizione_fase_iter"],
        "elezioni_comunali": ["elezioni_comunali__mart_serie_italia", "elezioni_comunali__mart_serie_regione",
                              "elezioni_comunali__mart_ranking_candidato"],
    }
    pnrr = []
    for slug, refs in pnrr_marts.items():
        entry = _clean(slug)
        entry["mart_refs"] = refs
        pnrr.append(entry)
    entries = [
        sbs,
        _clean("ade_cinque_per_mille", [2021, 2022, 2023]),
        _clean("fts_eu_grants", list(range(2019, 2026))),
        *pnrr,
    ]
    marts = [{"slug": ref, "dataset": "istat_sbs_imprese", "table": ref.split("__")[1], "layout": "year", "year": year,
              "location": {"type": "gcs", "path": f"gs://dataciviclab-mart/istat_sbs_imprese/{year}/{ref.split('__')[1]}.parquet",
                           "multi_file": False}}
             for ref in sbs["mart_refs"] for year in (2023, 2024)]
    for slug, refs in pnrr_marts.items():
        for ref in refs:
            table = ref.split("__")[1]
            marts.append({"slug": ref, "dataset": slug, "table": table, "layout": "year", "year": 2026,
                          "location": {"type": "gcs",
                                       "path": f"gs://dataciviclab-mart/{slug}/2026/{table}.parquet",
                                       "multi_file": False}})
    return entries, marts


def _mart_lister(marts):
    def lister(ref):
        return sorted(ep.to_https(m["location"]["path"]) for m in marts if m["slug"] == ref)
    return lister


@pytest.mark.parametrize("name", INTERROTTI)
def test_i_sette_loader_interrotti_hanno_copertura_dimostrata(name):
    entries, _ = _registry_interrotti()
    text = (ROOT / "src" / "data" / f"{name}.json.py").read_text(encoding="utf-8")
    provable, why, used = ep.static_coverage(text, entries)
    assert provable, f"{name}: {why}"
    assert used, f"{name}: nessuno slug riconosciuto"


@pytest.mark.parametrize("name", INTERROTTI)
def test_la_stima_conservativa_copre_i_file_registrati(name):
    """Registrazione reale del loader (offline) e stima: ogni file nominato dal
    loader prima di fermarsi sta nella stima, che include tutte le partizioni
    dichiarate e tutti i file dei mart dei dataset citati."""
    pytest.importorskip("lab_connectors.duckdb")
    entries, marts = _registry_interrotti()
    repo = {"schema_version": 2, "repo": "dataset-incubator", "datasets": [], "marts": marts}
    frozen = {"acb": {"generated_at": "2026-12-06T06:07:19", "datasets": {"test": entries}},
              "repos": {"dataset-incubator": repo}}
    result = ep.record(name, frozen)
    assert result["violation"] is False, result
    lister = _mart_lister(marts)
    recorded = {name: {**result, "complete": False}}  # come se si fosse interrotto
    recorded[name]["urls"] = sorted({f for u in result["urls"] for f in (lister_glob(u, entries, marts))})
    estimate = ep.loader_pairs(recorded, entries, {name: (ROOT / "src" / "data" / f"{name}.json.py").read_text(encoding="utf-8")},
                               mart_lister=lister)
    assert not estimate.uncovered
    covered = set(estimate.pairs[f"loader:{name}"])
    assert set(recorded[name]["urls"]) <= covered
    assert recorded[name]["urls"], f"{name}: nessun file registrato"


def lister_glob(url, entries, marts):
    """Espansione offline dei glob registrati (la fa la fase operativa)."""
    if "*" not in url:
        return [url]
    for entry in entries:
        if ep.to_https(entry["location"]["path"]) == url:
            return ep.dataset_files(entry)
    return sorted(ep.to_https(m["location"]["path"]) for m in marts
                  if url.split("*")[0] in ep.to_https(m["location"]["path"]))


@pytest.mark.parametrize(("source", "reason"), [
    ("from _util import single_file_ref\nslug = 'pnrr_' + 'gare'\nsingle_file_ref(slug)\n", "slug non letterale"),
    ("from _util import single_file_ref\nsingle_file_ref('dataset_sconosciuto')\n", "non è un dataset del registry"),
    ("import duckdb\nduckdb.sql(\"SELECT * FROM read_parquet('https://storage.googleapis.com/x/y.parquet')\")\n",
     "percorso o URL scritto nel loader"),
    ("from lab_connectors.gcs.paths import https_url\nhttps_url('mart', 'mart_parquet', slug='pnrr_gare')\n",
     "funzione non riconosciuta: lab_connectors.gcs.paths.https_url"),
])
def test_copertura_non_dimostrabile(source, reason):
    entries, _ = _registry_interrotti()
    provable, why, _ = ep.static_coverage(source, entries)
    assert provable is False and reason in why


# ── Limiti dell'analisi statica (verifica mirata del 06/12) ──────────────────
#
# Ogni sorgente qui sotto contiene anche una chiamata legittima: con 02f6c66
# l'analisi le dichiarava tutte dimostrabili (alias, funzioni come valore,
# costanti riassegnate, location assente o di un altro dataset, ...).

_LEGIT = "from _util import get_location, single_file_ref\nloc = get_location('pnrr_gare')\nref = single_file_ref('pnrr_gare', loc)\n"


@pytest.mark.parametrize(("source", "reason"), [
    # alias
    (_LEGIT + "from _util import single_file_ref as sfr\nsfr(compute(), loc)\n", "slug non letterale"),
    (_LEGIT + "from _views import mart_urls as m\nm(nome)\n", "slug non letterale"),
    # chiamate indirette
    (_LEGIT + "f = single_file_ref\nf(nome, loc)\n", "riferimento indiretto a single_file_ref"),
    (_LEGIT + "refs = list(map(single_file_ref, nomi))\n", "riferimento indiretto a single_file_ref"),
    (_LEGIT + "helpers = {'s': single_file_ref}\n", "riferimento indiretto a single_file_ref"),
    (_LEGIT + "oggetto.mart_urls('x')\n", "chiamata indiretta a .mart_urls"),
    # funzioni e moduli non riconosciuti
    (_LEGIT + "from _views import select_years\n", "funzione non riconosciuta: _views.select_years"),
    (_LEGIT + "from _util import GCS_BASE\n", "funzione non riconosciuta: _util.GCS_BASE"),
    (_LEGIT + "from lab_connectors.gcs import object_exists\n", "funzione non riconosciuta"),
    (_LEGIT + "import _util\n", "import non ammesso: _util"),
    (_LEGIT + "import importlib\n", "import non ammesso: importlib"),
    (_LEGIT + "import urllib.request\n", "import non ammesso"),
    (_LEGIT + "from _views import *\n", "import *"),
    (_LEGIT + "x = getattr(modulo, 'single_file_ref')\n", "builtin dinamico getattr"),
    (_LEGIT + "eval('1')\n", "builtin dinamico eval"),
    (_LEGIT + "u = open('url.txt').read()\n", "builtin dinamico open"),
    (_LEGIT + "u = sys.modules['_util']\n", "attributo dinamico .modules"),
    # nomi importati e costanti riassegnati
    (_LEGIT + "single_file_ref = altro\n", "nome importato riassegnato: single_file_ref"),
    ("from _util import get_location, single_file_ref\nSLUG = 'pnrr_gare'\nSLUG = calcola()\n"
     "single_file_ref(SLUG, get_location(SLUG))\n", "slug non letterale"),
    ("from _util import get_location, single_file_ref\nSLUG = 'pnrr_gare'\nSLUG += '_bis'\n"
     "single_file_ref(SLUG, get_location(SLUG))\n", "slug non letterale"),
    ("from _util import get_location, single_file_ref\nSLUG = 'pnrr_gare'\nfor SLUG in nomi:\n"
     "    single_file_ref(SLUG, get_location(SLUG))\n", "slug non letterale"),
    ("from _util import get_location, single_file_ref\nSLUG = 'pnrr_gare'\ndef f(SLUG):\n"
     "    return single_file_ref(SLUG, get_location(SLUG))\n", "slug non letterale"),
    ("from _util import get_location, single_file_ref\nSLUG = 'pnrr_gare'\ndef f():\n    global SLUG\n"
     "    SLUG = 'x'\nsingle_file_ref(SLUG, get_location(SLUG))\n", "slug non letterale"),
    # location: assente (percorso canonico) o di un altro dataset
    (_LEGIT + "single_file_ref('pnrr_gare')\n", "location non presa da get_location('pnrr_gare')"),
    (_LEGIT + "single_file_ref('pnrr_gare', {'path': percorso})\n", "location non presa"),
    (_LEGIT + "altra = get_location('pnrr_pagamenti')\nsingle_file_ref('pnrr_gare', altra)\n", "location non presa"),
    (_LEGIT + "loc2 = get_location('pnrr_gare')\nloc2 = altro\nsingle_file_ref('pnrr_gare', loc2)\n", "location non presa"),
    # dataset dove ci si aspetta un mart e viceversa
    (_LEGIT + "from _views import mart_urls\nmart_urls('pnrr_gare')\n", "non è un mart del registry"),
    (_LEGIT + "from _views import latest_year\nlatest_year('istat_sbs_imprese__mart_sbs_size')\n", "non è un dataset"),
    # URL spezzati o di altri servizi nei letterali
    (_LEGIT + "u = 'gs:' + '//bucket/x.parquet'\n", "percorso o URL scritto nel loader"),
    (_LEGIT + "u = 'https://example.org/x.parquet'\n", "percorso o URL scritto nel loader"),
])
def test_limiti_dell_analisi_statica(source, reason):
    entries, _ = _registry_interrotti()
    provable, why, _ = ep.static_coverage(source, entries)
    assert provable is False, source
    assert reason in why, why


def test_alias_e_location_legittimi_restano_dimostrabili():
    entries, _ = _registry_interrotti()
    source = ("from _util import get_location as gl, _parquet_refs as refs\nfrom _views import dataset_years\n"
              "SLUG = 'fts_eu_grants'\nposizione = gl(SLUG)\nurls = refs(SLUG, dataset_years(SLUG, since=2020), posizione)\n"
              "urls2 = refs(SLUG, [2019], location=gl('fts_eu_grants'))\n")
    assert ep.static_coverage(source, entries) == (True, "copertura dimostrata", ["fts_eu_grants"])


def test_dataset_senza_percorso_gs_non_e_dimostrabile():
    entries, _ = _registry_interrotti()
    for entry in entries:
        if entry["slug"] == "pnrr_gare":
            entry["location"] = {}
    provable, why, _ = ep.static_coverage(_LEGIT, entries)
    assert provable is False and "senza percorso gs://" in why


def test_la_stima_dei_dataset_multi_file_usa_le_partizioni():
    entry = _clean("elezioni_comunali", [2016, 2017])
    files = ep.dataset_files(entry)
    glob = ep.to_https(entry["location"]["path"])
    assert glob not in files and len(files) == 2
    entry_senza = {**entry, "partitions": {}}
    assert ep.dataset_files(entry_senza) == [glob]


def test_la_stima_non_usa_listing_anonima_per_clean():
    """Con le partizioni del registry il pre-flight non tocca il listing CLEAN."""
    entries, _ = _registry_interrotti()
    recorded = {"fts-eu-grants": {"urls": [], "complete": False, "violation": False, "error": "IndexError"}}

    def lister(url):
        raise AssertionError(f"listing CLEAN inatteso: {url}")

    result = ep.preflight(["fts-eu-grants"], ["fts-eu-grants"], cards_base=None, cards_full=False,
                          cards_only=[], recorder=lambda names: recorded, head=lambda u: 1,
                          cards_planner=lambda *a, **k: {}, mart_lister=lambda m: [],
                          glob_lister=lister, datasets=entries)
    assert result["ok"] is True, result["errors"]
    # 7 partizioni dichiarate (2019-2025), nessun file extra da listing.
    assert result["incremental"]["bytes"] == 7
    assert result["full_dynamic"]["complete"] is True and result["full_dynamic"]["bytes"] == 7


def test_expand_clean_non_coperto_non_fa_listing_anonimo():
    with pytest.raises(RuntimeError, match="glob CLEAN non coperto"):
        ep.expand([f"{U}dataciviclab-clean/x/*/f_*.parquet"])


def test_preflight_usa_partizioni_dal_registry_congelato_non_da_build_catalog(monkeypatch):
    """build_catalog non espone partitions: il pre-flight deve leggere il registry congelato."""
    from src.data._registry import build_catalog

    entry = {
        "slug": "demo",
        "name": "Demo",
        "stage": "published",
        "registry_source": "fonte",
        "category": "ambiente",
        "period": {"start": 2024, "end": 2025},
        "source": "Fonte",
        "source_id": "fonte",
        "location": {
            "type": "gcs",
            "path": "gs://dataciviclab-clean/p/demo/*/demo_*_clean.parquet",
            "multi_file": True,
        },
        "partitions": {"2024": 1, "2025": 1},
        "columns": [],
        "mart_refs": [],
    }
    raw_acb = {"generated_at": "2026-12-28T00:00:00", "datasets": {"fonte": [entry]}}
    catalog = build_catalog({"datasets": [entry], "signals_by_id": {}})["datasets"]
    assert all("partitions" not in item for item in catalog)

    glob = ep.to_https(entry["location"]["path"])
    frozen = {"acb": raw_acb, "repos": {}}
    recorded = {
        "catalog": {"urls": [glob], "complete": True, "violation": False, "error": None},
    }
    monkeypatch.setattr(ep, "freeze_inputs", lambda datasets: frozen)
    monkeypatch.setattr(ep, "record_loaders", lambda names, frozen=None: recorded)

    result = ep.preflight(
        ["catalog"], ["catalog"], cards_base=None, cards_full=False, cards_only=[],
        head=lambda u: 10, cards_planner=lambda *a, **k: {}, mart_lister=lambda m: [],
        datasets=catalog,
    )
    assert result["ok"] is True, result["errors"]
    assert result["incremental"]["bytes"] == 20


def test_preflight_glob_clean_scoperto_riporta_no_go_senza_crash():
    recorded = {"x": {"urls": [f"{U}dataciviclab-clean/x/*/f_*.parquet"],
                      "complete": True, "violation": False, "error": None}}
    result = ep.preflight(["x"], ["x"], cards_base=None, cards_full=False,
                          cards_only=[], recorder=lambda names: recorded, head=lambda u: 1,
                          cards_planner=lambda *a, **k: {}, mart_lister=lambda m: [],
                          datasets=DATASETS)
    assert result["ok"] is False
    assert any("glob CLEAN non coperto" in error for error in result["errors"])
    assert "NO-GO" in ep.summary_markdown(result)


def test_loader_non_invalidato_senza_copertura_rende_il_full_non_determinabile():
    entries, _ = _registry_interrotti()
    recorded = {
        "oscuro": {"urls": [], "complete": False, "violation": False, "error": "IndexError"},
        "pnrr-gare": {"urls": [url("gare")], "complete": True, "violation": False, "error": None},
    }
    result = ep.preflight(["pnrr-gare"], list(recorded), cards_base=None, cards_full=False, cards_only=[],
                          recorder=lambda names: recorded, head=lambda u: 1_000, cards_planner=lambda *a, **k: {},
                          mart_lister=lambda m: [], datasets=entries)
    # La run incrementale non usa "oscuro": non si ferma.
    assert result["ok"] is True
    full = result["full_dynamic"]
    # Con 02f6c66 qui c'era bytes == 1000: tetto sottostimato senza avviso.
    assert full["complete"] is False and full["bytes"] is None
    assert full["lower_bound_bytes"] == 1_000
    assert [u.split(":", 1)[0] for u in full["uncovered"]] == ["oscuro"]
    text = ep.summary_markdown(result)
    assert "Tetto del full dinamico: **non determinabile** (1 loader senza copertura dimostrata: oscuro)" in text


def test_full_con_dimensioni_non_verificabili_non_e_determinabile():
    result = ep.evaluate({}, {"loader:y": [url("a"), url("b")]}, {url("a"): 10, url("b"): None},
                         limit=GB, conservative=[])
    assert result["ok"] is True
    assert result["full_dynamic"]["bytes"] is None and result["full_dynamic"]["lower_bound_bytes"] == 10


def test_full_completo_resta_un_numero():
    result = ep.evaluate({}, {"loader:y": [url("a")]}, {url("a"): 10}, limit=GB, conservative=[])
    assert result["full_dynamic"]["complete"] is True and result["full_dynamic"]["bytes"] == 10


def test_loader_interrotto_senza_copertura_dimostrata_ferma_il_preflight():
    entries, _ = _registry_interrotti()
    recorded = {"oscuro": {"urls": [], "complete": False, "violation": False, "error": "IndexError"}}
    texts = {"oscuro": "from _util import single_file_ref\nslug = compute()\nsingle_file_ref(slug)\n"}
    estimate = ep.loader_pairs(recorded, entries, texts, mart_lister=lambda m: [])
    assert estimate.uncovered and "oscuro" not in {k.split(":", 1)[1] for k in estimate.pairs}
    result = ep.preflight(["oscuro"], ["oscuro"], cards_base=None, cards_full=False, cards_only=[],
                          recorder=lambda names: recorded, head=lambda u: 1, cards_planner=lambda *a, **k: {},
                          mart_lister=lambda m: [], datasets=entries)
    assert result["ok"] is False
    assert "copertura della stima conservativa non dimostrata per oscuro" in result["errors"][0]


@pytest.mark.parametrize("value", [None, "", "dcl-unknown/0", "nome con spazi"])
def test_dcl_client_name_obbligatorio(monkeypatch, value):
    if value is None:
        monkeypatch.delenv("DCL_CLIENT_NAME", raising=False)
    else:
        monkeypatch.setenv("DCL_CLIENT_NAME", value)
    result = ep.preflight(["voti-deputati"], ["voti-deputati"], cards_base=None, cards_full=False, cards_only=[],
                          recorder=lambda names: {}, head=lambda u: 1, cards_planner=lambda *a, **k: {},
                          mart_lister=lambda m: [], datasets=DATASETS)
    assert result["ok"] is False and "DCL_CLIENT_NAME" in result["errors"][0]
    assert ep.head_size(url("a")) is None, "senza identità valida nessuna HEAD"


def test_head_url_firma_solo_clean_col_signer(monkeypatch):
    """Con signer attivo la HEAD su CLEAN firma method=HEAD; MART resta pubblico."""
    import lab_connectors.gcs.paths as gcs_paths

    seen: list[tuple[str, object]] = []

    def fake_clean(uri: str, **kwargs: object) -> str:
        seen.append((uri, kwargs.get("method")))
        return "https://signed.example/" + uri

    monkeypatch.setenv("DCL_GCS_SIGNER", "signer@example")
    monkeypatch.delenv("DCL_CLEAN_SIGNING", raising=False)
    monkeypatch.setattr(gcs_paths, "clean_url", fake_clean)
    clean = f"{ep.GCS}dataciviclab-clean/x/y.parquet"
    mart = f"{ep.GCS}dataciviclab-mart/x/y.parquet"
    assert ep._head_url(clean) == "https://signed.example/gs://dataciviclab-clean/x/y.parquet"
    assert seen == [("gs://dataciviclab-clean/x/y.parquet", "HEAD")]
    assert ep._head_url(mart) == mart
    assert len(seen) == 1

    seen.clear()
    monkeypatch.setenv("DCL_CLEAN_SIGNING", "off")
    assert ep._head_url(clean) == clean
    assert seen == []

    monkeypatch.setenv("DCL_CLEAN_SIGNING", "on")
    assert ep._head_url(clean) == "https://signed.example/gs://dataciviclab-clean/x/y.parquet"
    assert seen == [("gs://dataciviclab-clean/x/y.parquet", "HEAD")]


def test_head_size_errore_firma_e_fail_closed(monkeypatch):
    """Un errore ADC/IAM sulla firma non interrompe il pre-flight: None."""

    def fail(_url: str) -> str:
        raise RuntimeError("signed_url: ADC non disponibile")

    monkeypatch.setattr(ep, "_head_url", fail)
    monkeypatch.setattr(
        ep.urllib.request,
        "urlopen",
        lambda *a, **k: (_ for _ in ()).throw(AssertionError("HEAD inattesa")),
    )
    assert ep.head_size(url("a")) is None
