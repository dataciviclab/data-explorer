"""Test di scripts/egress_preflight.py — pre-flight del traffico GCS (U-02, P5).

Tutto offline: registry, elenco dei mart, HEAD e registrazione dei loader sono
sostituiti da fixture. Nessuna richiesta di rete, nessun dato scaricato.
"""

from __future__ import annotations

import json
import sys
import urllib.error
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from scripts import egress_preflight as ep  # noqa: E402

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


def test_record_esegue_il_loader_con_la_connessione_finta(tmp_path, monkeypatch):
    pytest.importorskip("lab_connectors.duckdb")
    loaders = tmp_path / "src" / "data"
    loaders.mkdir(parents=True)
    (loaders / "prova.json.py").write_text(
        "import json, sys\n"
        "from lab_connectors.duckdb import safe_connect\n"
        "with safe_connect() as con:\n"
        f"    rows = con.sql(\"SELECT * FROM read_parquet('{url('prova')}')\").fetchall()\n"
        "    con.sql(\"SELECT * FROM read_parquet('gs://dataciviclab-mart/p/m.parquet')\").fetchall()[0]\n"
        "json.dump(rows, sys.stdout)\n",
        encoding="utf-8",
    )
    import lab_connectors.duckdb as duckdb_connectors

    # record() è pensato per un processo dedicato: qui si ripristina tutto dopo.
    import duckdb

    monkeypatch.setattr(duckdb_connectors, "safe_connect", duckdb_connectors.safe_connect)
    monkeypatch.setattr(duckdb, "connect", duckdb.connect)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(sys, "path", list(sys.path))
    for name in ("_util", "_views"):
        monkeypatch.delitem(sys.modules, name, raising=False)
    monkeypatch.setattr(ep, "ROOT", tmp_path)
    monkeypatch.setattr(ep, "LOADERS_DIR", loaders)
    result = ep.record("prova")
    # Risultati vuoti: il loader si ferma all'IndexError, ma i file sono registrati.
    assert result["urls"] == [url("prova"), f"{U}dataciviclab-mart/p/m.parquet"]
    assert result["complete"] is False and result["error"].startswith("IndexError")


def test_record_non_legge_dati_neanche_dagli_helper_o_da_duckdb(tmp_path, monkeypatch):
    """Un helper che ha già importato `safe_connect` viene sostituito; una
    connessione DuckDB aperta direttamente fallisce invece di leggere."""
    pytest.importorskip("lab_connectors.duckdb")
    import duckdb
    import lab_connectors.duckdb as duckdb_connectors

    loaders = tmp_path / "src" / "data"
    loaders.mkdir(parents=True)
    (loaders / "_util.py").write_text(
        "from lab_connectors.duckdb import safe_connect\n"
        "def load(ref):\n"
        "    with safe_connect() as con:\n"
        "        return con.sql(f\"SELECT * FROM read_parquet('{ref}')\").fetchall()\n",
        encoding="utf-8",
    )
    (loaders / "via-helper.json.py").write_text(
        f"from _util import load\nload('{url('helper')}')\n", encoding="utf-8")
    (loaders / "diretto.json.py").write_text(
        f"import duckdb\nduckdb.connect().sql(\"SELECT * FROM read_parquet('{url('diretto')}')\")\n",
        encoding="utf-8")
    monkeypatch.setattr(duckdb_connectors, "safe_connect", duckdb_connectors.safe_connect)
    monkeypatch.setattr(duckdb, "connect", duckdb.connect)
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(sys, "path", list(sys.path))
    for name in ("_util", "_views"):
        monkeypatch.delitem(sys.modules, name, raising=False)
    monkeypatch.setattr(ep, "ROOT", tmp_path)
    monkeypatch.setattr(ep, "LOADERS_DIR", loaders)
    # Il finto `_util` è importato prima della registrazione, come in un processo
    # che lo avesse già caricato: il nome legato all'import va sostituito.
    sys.path.insert(0, str(loaders))
    import _util  # noqa: F401

    helper = ep.record("via-helper")
    assert helper == {"urls": [url("helper")], "complete": True, "error": None}
    direct = ep.record("diretto")
    assert direct["complete"] is False
    assert "lettura di dati vietata" in direct["error"]


# ── Coppie loader-file e stima conservativa ─────────────────────────────────


def test_loader_interrotto_stima_conservativa_su_dataset_e_mart_citati(monkeypatch):
    monkeypatch.setattr(ep, "mart_files", lambda mart: [f"{U}dataciviclab-mart/{mart}.parquet"])
    recorded = {
        "voti-deputati": {"urls": [url("op/camera_voti/2026/camera_voti_2026_clean")], "complete": False, "error": "IndexError"},
        "catalog": {"urls": [], "complete": True, "error": None},
    }
    texts = {"voti-deputati": 'anni = dataset_years("camera_voti")', "catalog": ""}
    estimate = ep.loader_pairs(recorded, DATASETS, texts)
    assert estimate.pairs["loader:voti-deputati"] == [
        f"{U}dataciviclab-clean/op/camera_voti/2026/camera_voti_2026_clean.parquet",
        f"{U}dataciviclab-mart/camera_voti__mart_sintesi.parquet",
    ]
    assert estimate.pairs["loader:catalog"] == []
    assert estimate.conservative == ["voti-deputati (IndexError)"]


def test_dataset_multi_file_conta_ogni_partizione():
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
