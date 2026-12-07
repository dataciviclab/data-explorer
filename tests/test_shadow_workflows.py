"""Registro della serie in ombra senza deploy, e riferimento del job equivalence (U-02).

- deploy.yml non rifà il deploy per un commit che tocca solo il registro
  (`docs/shadow-series.json`) e conserva l'artifact delle Pages 14 giorni;
- il job `equivalence` di site-from-snapshot.yml usa come riferimento il deploy
  dell'ultimo commit che ha toccato altro, così un aggiornamento del registro non
  rende indisponibile il deploy dello stesso sito;
- una PR che tocca solo il registro fa soltanto le verifiche offline.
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

import ci_classify  # noqa: E402

REGISTRO = "docs/shadow-series.json"


def _workflow(name: str) -> dict:
    return yaml.safe_load((ROOT / ".github/workflows" / name).read_text(encoding="utf-8"))


def _on(workflow: dict) -> dict:
    return workflow.get("on", workflow.get(True))


def _steps(workflow: dict, job: str) -> list[dict]:
    return workflow["jobs"][job]["steps"]


def test_deploy_ignora_solo_il_registro_e_conserva_l_artifact_14_giorni():
    deploy = _workflow("deploy.yml")
    assert _on(deploy)["push"] == {"branches": ["main"], "paths-ignore": [REGISTRO]}
    pages = next(s for s in _steps(deploy, "build") if s.get("uses", "").startswith("actions/upload-pages-artifact@"))
    assert pages["with"]["retention-days"] == 14
    assert pages["with"]["path"] == "dist/observable"


def test_equivalence_risale_al_commit_del_deploy_con_lo_stesso_elenco():
    site = _workflow("site-from-snapshot.yml")
    steps = _steps(site, "equivalence")
    names = [s.get("name") for s in steps]
    checkout = next(s for s in steps if s.get("uses", "").startswith("actions/checkout@"))
    assert checkout["with"]["fetch-depth"] == 0
    ref = steps[names.index("Deploy reference commit")]
    assert names.index("Deploy reference commit") < names.index("Deploy of the same commit")
    assert f"':(exclude){REGISTRO}'" in ref["run"] and f"grep -vx '{REGISTRO}'" in ref["run"]
    deploy_step = steps[names.index("Deploy of the same commit")]
    assert deploy_step["env"]["SHA"] == "${{ steps.ref.outputs.sha }}"
    # L'elenco escluso è lo stesso del paths-ignore di deploy.yml.
    assert _on(_workflow("deploy.yml"))["push"]["paths-ignore"] == [REGISTRO]


def test_una_pr_che_tocca_solo_il_registro_fa_solo_verifiche_offline():
    result = ci_classify.classify([REGISTRO], ci_classify.load_allowlist())
    assert result["integration"] is False


def _git(repo: Path, *args: str) -> str:
    out = subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *args],
                         check=True, capture_output=True, text=True)
    return out.stdout.strip()


def _commit(repo: Path, path: str, text: str) -> str:
    file = repo / path
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(text, encoding="utf-8")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", path)
    return _git(repo, "rev-parse", "HEAD")


def _resolve(repo: Path, sha: str, tmp_path: Path) -> tuple[int, str]:
    bash = shutil.which("bash")
    if not bash:
        pytest.skip("bash necessario")
    run = next(s for s in _steps(_workflow("site-from-snapshot.yml"), "equivalence")
               if s.get("name") == "Deploy reference commit")["run"]
    out = tmp_path / "output.txt"
    out.unlink(missing_ok=True)
    env = {**os.environ, "SHA": sha, "GITHUB_OUTPUT": str(out)}
    done = subprocess.run([bash, "-e", "-c", run], cwd=repo, env=env, capture_output=True, text=True, check=False)
    return done.returncode, out.read_text(encoding="utf-8").strip() if out.exists() else done.stdout + done.stderr


def test_aggiornamenti_del_registro_non_spostano_il_riferimento(tmp_path):
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    sito = _commit(repo, "src/index.md", "a\n")
    _commit(repo, REGISTRO, "[]\n")
    registro2 = _commit(repo, REGISTRO, "[1]\n")
    code, output = _resolve(repo, registro2, tmp_path)
    assert code == 0 and output == f"sha={sito}", output
    # Un commit che tocca il sito diventa il nuovo riferimento.
    nuovo = _commit(repo, "src/index.md", "b\n")
    code, output = _resolve(repo, nuovo, tmp_path)
    assert code == 0 and output == f"sha={nuovo}", output
    # Un commit che tocca sito e registro insieme ha il proprio deploy.
    (repo / "src/index.md").write_text("c\n", encoding="utf-8")
    (repo / REGISTRO).write_text("[2]\n", encoding="utf-8")
    _git(repo, "commit", "-qam", "entrambi")
    entrambi = _git(repo, "rev-parse", "HEAD")
    code, output = _resolve(repo, entrambi, tmp_path)
    assert code == 0 and output == f"sha={entrambi}", output
