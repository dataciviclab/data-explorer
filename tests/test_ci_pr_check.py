"""Test della CI delle PR (U-02, accordo su platform-prototype#4).

Classificazione dei file, trigger e struttura di pr-check.yml, isolamento di
rete delle verifiche offline, attribuzione del traffico GCS. Tutto offline.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_cards  # noqa: E402
import ci_classify  # noqa: E402
import ci_offline  # noqa: E402
import prefetch  # noqa: E402

WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/pr-check.yml").read_text(encoding="utf-8"))
JOBS = WORKFLOW["jobs"]
ON = WORKFLOW[True]  # PyYAML legge la chiave `on` come booleano


# ── Allowlist e classificazione ─────────────────────────────────────────────


def test_allowlist_reale_minima_e_motivata():
    entries = ci_classify.load_allowlist()
    assert entries, "allowlist vuota"
    assert all(reason for _, reason in entries)
    patterns = {p for p, _ in entries}
    # Mai nell'allowlist: CI, classificazione, build del sito, dati.
    for forbidden in (".github/workflows/pr-check.yml", ".github/ci-offline-allowlist.txt", "scripts/ci_classify.py",
                      "scripts/ci_offline.py", "scripts/**", "src/**", "catalog/**", "package.json"):
        assert forbidden not in patterns


@pytest.mark.parametrize(("text", "message"), [
    ("tests/**\n", "senza motivo"),
    ("tests/**  #   \n", "senza motivo"),
    ("../fuori  # motivo\n", "pattern non valido"),
    ("/assoluto  # motivo\n", "pattern non valido"),
])
def test_allowlist_non_valida(tmp_path, text, message):
    path = tmp_path / "allow.txt"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        ci_classify.load_allowlist(path)


@pytest.mark.parametrize(("files", "integration"), [
    # PR P5 (#337) e P3: solo file fuori dal build del sito → solo offline.
    (["scripts/egress_preflight.py", "scripts/snapshot.py", ".github/workflows/data.yml", "tests/test_egress_preflight.py"], False),
    (["scripts/shadow-equivalence.mjs", "tests/shadow-equivalence.test.mjs", ".github/workflows/site-from-snapshot.yml"], False),
    (["docs/snapshots.md"], False),
    # Qualsiasi file fuori allowlist → build completo, anche uno solo.
    (["tests/test_x.py", "src/data/farmacie.json.py"], True),
    (["scripts/build_cards.py"], True),
    (["scripts/prefetch.py"], True),
    (["scripts/ci_classify.py"], True),
    ([".github/ci-offline-allowlist.txt"], True),
    ([".github/workflows/pr-check.yml"], True),
    (["package.json"], True),
    (["catalog/themes.json"], True),
    (["src/data/_util.py"], True),
    (["scripts/egress_preflight.py.bak"], True),
    ([], True),  # diff illeggibile o vuoto: build completo
])
def test_classificazione_conservativa(files, integration):
    result = ci_classify.classify(files, ci_classify.load_allowlist())
    assert result["integration"] is integration, result


def test_glob_dell_allowlist():
    entries = [("tests/**", "t"), ("scripts/a.py", "a"), ("docs/*.md", "d")]
    assert ci_classify.allowed("tests/sub/dir/x.py", entries)
    assert ci_classify.allowed("scripts/a.py", entries)
    assert ci_classify.allowed("docs/x.md", entries)
    assert not ci_classify.allowed("docs/sub/x.md", entries), "* non attraversa le cartelle"
    assert not ci_classify.allowed("scripts/a.pyc", entries)
    assert not ci_classify.allowed("src/tests/x.py", entries)


# ── Trigger e struttura del workflow ────────────────────────────────────────


def test_trigger_invariati_piu_allowlist_e_avvio_del_maintainer():
    paths = ON["pull_request"]["paths"]
    for path in ("scripts/**", "tests/**", "src/data/**", ".github/workflows/pr-check.yml", "package.json"):
        assert path in paths
    assert ".github/ci-offline-allowlist.txt" in paths
    assert ON["pull_request"]["branches"] == ["main"]
    assert ON["workflow_dispatch"]["inputs"]["sha"]["required"] is True
    assert "push" not in ON, "nessun trigger su push"
    assert WORKFLOW["permissions"] == {"contents": "read"}


def _steps(job):
    return JOBS[job]["steps"]


def _runs(job):
    return "\n".join(step.get("run", "") for step in _steps(job))


def test_job_offline_senza_rete_verificata_e_senza_passi_che_leggono_dati():
    names = [step.get("name") for step in _steps("offline")]
    assert names.index("Verify network isolation") < names.index("Lint") < names.index("Unit tests (no network)")
    runs = _runs("offline")
    assert "python3 scripts/ci_offline.py probe" in runs
    assert "python3 scripts/ci_offline.py run -- npm test" in runs
    for reading in ("prefetch.py", "npm run cards", "build:loaders", "npm run audit"):
        assert reading not in runs
    assert "DCL_CLIENT_NAME" not in str(JOBS["offline"])


def test_integrazione_attribuita_e_solo_per_le_pr_che_la_richiedono():
    job = JOBS["integration"]
    assert job["needs"] == ["classify", "offline"]
    assert "needs.classify.outputs.integration == 'true'" in job["if"]
    assert "needs.classify.outputs.fork != 'true'" in job["if"]
    assert job["env"]["DCL_CLIENT_NAME"] == "dcl-data-explorer-pr/${{ github.run_id }}"
    first = _steps("integration")[0]
    assert first["name"] == "Require traffic attribution" and "dcl-unknown" in first["run"] and "exit 1" in first["run"]
    runs = _runs("integration")
    for reading in ("prefetch.py", "npm run cards", "npm run build:loaders"):
        assert reading in runs
    # Nessun altro job può leggere GCS.
    for name in ("classify", "offline", "integration-fork"):
        assert "prefetch.py" not in _runs(name) and "build:loaders" not in _runs(name)


def test_avvio_del_maintainer_con_cache_solo_in_lettura():
    writes = [s for s in _steps("integration") if s.get("uses", "").startswith("actions/cache@")]
    reads = [s for s in _steps("integration") if s.get("uses", "").startswith("actions/cache/restore@")]
    assert writes and all(s["if"] == "github.event_name == 'pull_request'" for s in writes)
    assert reads and all(s["if"] == "github.event_name == 'workflow_dispatch'" for s in reads)


def test_pr_da_fork_integrazione_saltata_dichiarata_e_bloccante():
    job = JOBS["integration-fork"]
    assert "needs.classify.outputs.fork == 'true'" in job["if"]
    run = _steps("integration-fork")[0]["run"]
    assert "GITHUB_STEP_SUMMARY" in run and "workflow_dispatch" in run and "exit 1" in run
    fork_step = next(s for s in _steps("classify") if s.get("id") == "fork")
    assert "head.repo.full_name" in str(fork_step)


def test_classify_usa_lo_script_e_il_maintainer_forza_il_build_completo():
    run = next(s for s in _steps("classify") if s.get("id") == "classify")["run"]
    assert "python3 scripts/ci_classify.py" in run
    assert 'if [ "$EVENT" = workflow_dispatch ]' in run and "integration=true" in run


# ── Isolamento delle verifiche offline ──────────────────────────────────────

NET_DEV = "Inter-|   Receive\n face |bytes\n    lo: 0 0\n"
NET_DEV_ETH = NET_DEV + "  eth0: 1 2\n"


def _no_dns(host):
    raise OSError("no dns")


def test_stato_di_rete_dentro_il_namespace():
    assert ci_offline.inside_status(NET_DEV, _no_dns) == ci_offline.ISOLATED
    assert ci_offline.inside_status(NET_DEV_ETH, _no_dns).startswith("NON ISOLATO interfacce=['eth0']")
    assert "dns=True" in ci_offline.inside_status(NET_DEV, lambda host: [("ok",)])


@pytest.mark.skipif(not Path("/proc/net/dev").exists(), reason="solo Linux")
def test_prefisso_scelto_solo_se_verificato():
    outcomes = {"a": "NON ISOLATO interfacce=['eth0'] dns=True", "b": ci_offline.ISOLATED}
    assert ci_offline.isolation_prefix([["a"], ["b"]], probe=lambda p: outcomes[p[0]]) == ["b"]
    with pytest.raises(RuntimeError, match="nessun isolamento di rete verificato"):
        ci_offline.isolation_prefix([["a"]], probe=lambda p: outcomes[p[0]])


def test_fuori_da_linux_non_si_esegue(monkeypatch):
    monkeypatch.setattr(ci_offline.os, "name", "nt")
    with pytest.raises(RuntimeError, match="solo su Linux"):
        ci_offline.isolation_prefix()


def _isolation_available():
    try:
        ci_offline.isolation_prefix()
        return True
    except RuntimeError:
        return False


@pytest.mark.skipif(not Path("/proc/net/dev").exists() or not _isolation_available(),
                    reason="namespace di rete non disponibile")
def test_il_comando_offline_non_vede_la_rete():
    probe = "import socket\ntry:\n    socket.create_connection(('192.0.2.1', 443), timeout=3)\n    print('RETE')\nexcept OSError as e:\n    print('BLOCCATA', e.errno)\n"
    out = subprocess.run([sys.executable, str(ROOT / "scripts/ci_offline.py"), "run", "--", sys.executable, "-c", probe],
                         capture_output=True, text=True, check=False)
    assert out.returncode == 0, out.stderr
    assert out.stdout.startswith("BLOCCATA")


@pytest.mark.skipif(os.environ.get("GITHUB_ACTIONS") != "true", reason="verifica del runner GitHub")
def test_sul_runner_github_l_isolamento_e_disponibile():
    assert ci_offline.isolation_prefix()[0] in ("unshare", "sudo")


# ── Attribuzione del traffico ───────────────────────────────────────────────


@pytest.mark.parametrize(("value", "ok"), [
    (None, False), ("", False), ("dcl-unknown/0", False), ("nome con spazi", False),
    ("dcl-data-explorer-pr/123", True), ("dcl-locale-matteo/1", True),
])
def test_identita_obbligatoria_negli_script_python(monkeypatch, value, ok):
    if value is None:
        monkeypatch.delenv("DCL_CLIENT_NAME", raising=False)
    else:
        monkeypatch.setenv("DCL_CLIENT_NAME", value)
    assert prefetch.require_client_name() is ok
    assert build_cards.require_client_name() is ok


def test_prefetch_senza_identita_non_esegue_loader(tmp_path, monkeypatch):
    monkeypatch.delenv("DCL_CLIENT_NAME", raising=False)
    report = tmp_path / "report.txt"
    report.write_text("farmacie\n", encoding="utf-8")
    assert prefetch.main(["--report", str(report)]) == 1


@pytest.mark.skipif(shutil.which("node") is None, reason="node non disponibile")
@pytest.mark.parametrize(("value", "code"), [(None, 1), ("dcl-unknown/0", 1), ("dcl-data-explorer-pr/1", 0)])
def test_identita_obbligatoria_negli_script_npm(value, code):
    env = {k: v for k, v in os.environ.items() if k != "DCL_CLIENT_NAME"}
    if value is not None:
        env["DCL_CLIENT_NAME"] = value
    out = subprocess.run(["node", str(ROOT / "scripts/require-client-name.mjs")], env=env, capture_output=True, check=False)
    assert out.returncode == code


def test_gli_script_npm_che_leggono_gcs_richiedono_l_identita():
    import json

    scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
    for name in ("cards", "cards:dry", "build:loaders", "dev:loaders"):
        assert scripts[name].startswith("node scripts/require-client-name.mjs && "), name
    for name in ("build", "dev", "test", "lint"):
        assert "require-client-name" not in scripts[name], name
