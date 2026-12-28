"""Test per scripts/run_loader.py — confine unico di redazione dei loader."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
RUNNER = ROOT / "scripts" / "run_loader.py"
SECRET_URL = "https://storage.googleapis.com/b/f.parquet?X-Goog-Signature=TOPSECRET"


def _run_loader(tmp_path: Path, name: str, body: str) -> subprocess.CompletedProcess[str]:
    loader = tmp_path / f"{name}.json.py"
    loader.write_text(body, encoding="utf-8")
    return subprocess.run(
        [sys.executable, str(RUNNER), str(loader)],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_stdout_resta_json_e_stderr_viene_redatto(tmp_path) -> None:
    result = _run_loader(
        tmp_path,
        "ok",
        "import json, sys\n"
        f"print('warning {SECRET_URL}', file=sys.stderr)\n"
        "json.dump([{'ok': True}], sys.stdout)\n",
    )
    assert result.returncode == 0
    assert json.loads(result.stdout) == [{"ok": True}]
    assert "TOPSECRET" not in result.stderr
    assert "https://storage.googleapis.com/b/f.parquet" in result.stderr


def test_eccezione_non_espone_firma_nel_traceback(tmp_path) -> None:
    result = _run_loader(
        tmp_path,
        "errore",
        "import sys\n"
        f"url = {SECRET_URL!r}\n"
        "try:\n"
        "    raise ValueError(f'inner {url}')\n"
        "except ValueError as inner:\n"
        "    exc = RuntimeError(f'boom {url}')\n"
        "    exc.add_note(f'nota {url}')\n"
        "    raise exc from inner\n",
    )
    assert result.returncode == 1
    assert "TOPSECRET" not in result.stderr
    assert "RuntimeError" in result.stderr
    assert "boom https://storage.googleapis.com/b/f.parquet" in result.stderr


def test_system_exit_con_stringa_redatto(tmp_path) -> None:
    result = _run_loader(
        tmp_path,
        "exit",
        f"raise SystemExit('fallito {SECRET_URL}')\n",
    )
    assert result.returncode == 1
    assert "TOPSECRET" not in result.stderr
    assert "fallito https://storage.googleapis.com/b/f.parquet" in result.stderr


def test_loader_con_safe_connect_che_fallisce_non_espone_firma(tmp_path) -> None:
    pytest.importorskip("duckdb")
    result = _run_loader(
        tmp_path,
        "safe_connect",
        "import sys\n"
        "sys.path.insert(0, 'src/data')\n"
        "from lab_connectors.duckdb import safe_connect\n"
        "url = '/tmp/nonexistent_x.parquet?X-Goog-Signature=TOPSECRET'\n"
        "with safe_connect() as con:\n"
        "    con.sql(f\"SELECT * FROM read_parquet('{url}')\").fetchall()\n",
    )
    assert result.returncode == 1
    assert "TOPSECRET" not in result.stderr
    assert "nonexistent_x.parquet" in result.stderr
