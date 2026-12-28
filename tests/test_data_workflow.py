"""data.yml: coerenza tra pubblicazione, monitoraggio ed esito (U-02, H3).

Simulazione deterministica degli step `size` e `Summary` estratti dal
workflow ed eseguiti con bash, con `gh` finto e un repository git temporaneo:
nessuna chiamata a GitHub, nessun accesso a GCS.
"""

import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/data.yml").read_text(encoding="utf-8"))
STEPS = {step.get("id") or step.get("name"): step for step in WORKFLOW["jobs"]["snapshot"]["steps"]}


def _bash():
    git_bash = Path(r"C:\Program Files\Git\bin\bash.exe")
    if os.name == "nt":
        return str(git_bash) if git_bash.exists() else None
    return shutil.which("bash")


BASH = _bash()
needs_bash = pytest.mark.skipif(BASH is None, reason="bash non disponibile")


def test_monitoraggio_non_bloccante_e_solo_dopo_un_push_riuscito():
    size = STEPS["size"]
    assert size["continue-on-error"] is True
    assert size["if"] == "steps.publish.outcome == 'success'"
    summary = STEPS["Summary"]
    assert summary["if"] == "always()"
    assert "exit 0" in summary["run"]
    assert "${{ steps.publish.outputs.sha }}" == summary["env"]["PUBLISHED"]
    assert "job.status" not in json.dumps(summary)  # l'esito si legge dagli step, non dal job


def test_pubblicazione_solo_se_build_riuscito_e_push_non_forzato():
    publish = STEPS["publish"]
    assert "if" not in publish
    assert "--force" not in publish["run"]
    # lo SHA pubblicato si scrive solo dopo il push riuscito
    run = publish["run"]
    assert run.index('push origin "HEAD:refs/heads/${SNAPSHOT_BRANCH}"') < run.index('echo "sha=')


def _git_repo(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    index = {"snapshot_id": "2026-12-05T04:00:00Z-9", "files": [{"reused_from": None, "bytes": 2_000_000}],
             "inputs": [{"id": "acb_topic_index", "source_updated_at": "2026-12-05T01:00:00", "freshness": "fresh"}],
             "last_run": {"at": "2026-12-05T04:01:00Z"}}
    (repo / "index.json").write_text(json.dumps(index), encoding="utf-8")
    env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.org",
           "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.org"}
    for cmd in (["git", "init", "-q"], ["git", "add", "index.json"], ["git", "commit", "-qm", "s"]):
        subprocess.run(cmd, cwd=repo, check=True, env=env)
    sha = subprocess.run(["git", "rev-parse", "HEAD"], cwd=repo, check=True, capture_output=True, text=True).stdout.strip()
    return repo, sha


def _run(script, tmp_path, cwd, env):
    summary = tmp_path / "summary.md"
    output = tmp_path / "output.txt"
    summary.write_text("", encoding="utf-8")
    output.write_text("", encoding="utf-8")
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir(exist_ok=True)
    # python3 del runner = l'interprete dei test (su Windows `python3` può non esistere)
    shim = fake_bin / "python3"
    shim.write_text(f'#!/usr/bin/env bash\nexec "{Path(sys.executable).as_posix()}" "$@"\n', encoding="utf-8", newline="\n")
    shim.chmod(0o755)
    script_file = tmp_path / "step.sh"
    script_file.write_text(script, encoding="utf-8", newline="\n")
    full_env = {
        **os.environ,
        "GITHUB_STEP_SUMMARY": str(summary).replace("\\", "/"),
        "GITHUB_OUTPUT": str(output).replace("\\", "/"),
        "RUNNER_TEMP": str(tmp_path).replace("\\", "/"),
        "GITHUB_REPOSITORY": "dataciviclab/data-explorer",
        "PATH": f"{fake_bin}{os.pathsep}{os.environ['PATH']}",
        **env,
    }
    proc = subprocess.run([BASH, str(script_file).replace("\\", "/")], cwd=cwd, env=full_env,
                          capture_output=True, text=True, encoding="utf-8")
    return proc, summary.read_text(encoding="utf-8"), output.read_text(encoding="utf-8")


def _fake_gh(tmp_path, body):
    fake_bin = tmp_path / "bin"
    fake_bin.mkdir(exist_ok=True)
    gh = fake_bin / "gh"
    gh.write_text(f"#!/usr/bin/env bash\n{body}\n", encoding="utf-8", newline="\n")
    gh.chmod(0o755)


@needs_bash
def test_errore_del_monitoraggio_dopo_il_push_non_cambia_la_pubblicazione(tmp_path):
    repo, sha = _git_repo(tmp_path)
    _fake_gh(tmp_path, "echo 'HTTP 502' >&2; exit 1")
    proc, _, output = _run(STEPS["size"]["run"], tmp_path, repo, {})
    assert proc.returncode == 0
    assert "status=error" in output
    assert "monitoraggio della dimensione del repository non riuscito" in proc.stdout
    proc, summary, _ = _run(STEPS["Summary"]["run"], tmp_path, repo, {
        "BASE_SHA": "b" * 40, "BUILD_OUTCOME": "success", "PUBLISH_OUTCOME": "success", "PUBLISHED": sha,
        "CHANGED": "true", "SIZE_OUTCOME": "success", "SIZE_STATUS": "error", "SIZE_MB": ""})
    assert proc.returncode == 0
    assert f"- pubblicato `{sha}`: dati nuovi" in summary
    assert "ultima run riuscita 2026-12-05T04:01:00Z" in summary
    assert "monitoraggio della dimensione non riuscito (non bloccante)" in summary
    assert "nessuna pubblicazione" not in summary


@needs_bash
def test_soglia_di_1_gb_e_dati_invariati(tmp_path):
    repo, sha = _git_repo(tmp_path)
    _fake_gh(tmp_path, "echo 1200000")
    proc, _, output = _run(STEPS["size"]["run"], tmp_path, repo, {})
    assert proc.returncode == 0 and "status=over" in output and "mb=1171" in output
    proc, summary, _ = _run(STEPS["Summary"]["run"], tmp_path, repo, {
        "BASE_SHA": "b" * 40, "BUILD_OUTCOME": "success", "PUBLISH_OUTCOME": "success", "PUBLISHED": sha,
        "CHANGED": "false", "SIZE_OUTCOME": "success", "SIZE_STATUS": "over", "SIZE_MB": "1171"})
    assert f"- pubblicato `{sha}`: dati invariati, solo l'indice" in summary
    assert "**repository oltre 1 GB** (1171 MB)" in summary


@needs_bash
@pytest.mark.parametrize("build,publish,reason", [
    ("failure", "skipped", "produzione o validazione dello snapshot non riuscita"),
    ("success", "failure", "push non riuscito o rifiutato"),
])
def test_nessuna_pubblicazione_dichiarata_con_il_motivo(tmp_path, build, publish, reason):
    repo, _ = _git_repo(tmp_path)
    proc, summary, _ = _run(STEPS["Summary"]["run"], tmp_path, repo, {
        "BASE_SHA": "b" * 40, "BUILD_OUTCOME": build, "PUBLISH_OUTCOME": publish, "PUBLISHED": "",
        "CHANGED": "", "SIZE_OUTCOME": "skipped", "SIZE_STATUS": "", "SIZE_MB": ""})
    assert proc.returncode == 0  # il riepilogo non cambia l'esito: fallisce lo step che ha fallito
    assert f"**nessuna pubblicazione** ({reason}): online resta `{'b' * 40}`; last_run non avanza" in summary
    assert f"::error::snapshot non pubblicato ({reason})" in proc.stderr
    assert "monitoraggio" not in summary


def test_snapshot_wif_e_firma_clean_senza_segreti_statici():
    assert WORKFLOW["permissions"] == {"contents": "write", "id-token": "write"}
    job = WORKFLOW["jobs"]["snapshot"]
    assert "DCL_GCS_SIGNER" in job["env"]
    assert "vars.DCL_CLEAN_SIGNING || 'off'" in job["env"]["DCL_CLEAN_SIGNING"]
    steps = job["steps"]
    auth = next(s for s in steps if str(s.get("uses", "")).startswith("google-github-actions/auth@"))
    assert auth.get("if") == "env.DCL_CLEAN_SIGNING == 'on'"
    assert "workload_identity_provider" in auth["with"]
    assert "project_id" in auth["with"]
    assert "service_account" not in auth["with"]
    assert "secrets." not in json.dumps(WORKFLOW)
    python_idx = next(i for i, s in enumerate(steps) if s.get("name") == "Python setup")
    auth_idx = steps.index(auth)
    assert python_idx < auth_idx
