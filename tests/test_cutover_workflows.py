"""Guardie del cutover U-02 (fase 3 di SNAPSHOTS.md §9).

Dopo il cutover il sito si pubblica solo compilando da uno snapshot:

- ``deploy.yml`` parte da ``main`` (push, ``workflow_run`` di ``data.yml`` sul
  branch ``main``, ``workflow_dispatch``) e non legge GCS;
- la pubblicazione dello snapshot avviene solo da ``main``;
- lo SHA indicato a mano nel deploy deve appartenere alla storia di
  ``snapshots``;
- il workflow di verifica in ombra non esiste più.
"""

from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]
WORKFLOWS = ROOT / ".github" / "workflows"


def _workflow(name: str) -> dict:
    # BaseLoader conserva la chiave YAML `on` come stringa.
    return yaml.load((WORKFLOWS / name).read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _steps(workflow: dict, job: str) -> list[dict]:
    return workflow["jobs"][job]["steps"]


def test_il_deploy_si_innesca_solo_da_main_e_solo_da_snapshot():
    deploy = _workflow("deploy.yml")
    assert deploy["on"]["push"] == {
        "branches": ["main"], "paths-ignore": ["docs/shadow-series.json"]}
    run = deploy["on"]["workflow_run"]
    assert run["workflows"] == ["Data snapshot (U-02)"]
    assert run["branches"] == ["main"]
    build = deploy["jobs"]["build"]
    assert "github.event.workflow_run.conclusion == 'success'" in build["if"]


def test_il_deploy_non_esegue_loader_ne_legge_gcs():
    steps = _steps(_workflow("deploy.yml"), "build")
    runs = "\n".join(step.get("run", "") for step in steps)
    uses = [step.get("uses", "") for step in steps]
    assert "npm run build" in runs
    for vietato in ("build:loaders", "prefetch.py", "invalidate_cache.py", "npm run cards", "npm run audit"):
        assert vietato not in runs, vietato
    assert not any(u.startswith("dataciviclab/.github/actions/python-setup") for u in uses)
    assert not any(u.startswith("actions/cache") for u in uses)
    build = next(step for step in steps if step.get("name") == "Build site from snapshot (no loaders)")
    assert build["env"]["PYTHON3"] == "false"
    assert "test ! -e src/.observablehq" in build["run"]


def _snapshot_step() -> dict:
    return next(s for s in _steps(_workflow("deploy.yml"), "build") if s.get("id") == "snapshot")


def test_lo_sha_manuale_del_deploy_appartiene_alla_storia_di_snapshots():
    run = _snapshot_step()["run"]
    assert "compare/${INPUT_SHA}...${tip}" in run
    assert "non appartiene alla storia di snapshots" in run
    assert "[[ ! \"$INPUT_SHA\" =~ ^[0-9a-f]{40}$ ]]" in run


def _run_snapshot_step(tmp_path, *, input_sha: str, tip: str = "a" * 40,
                       status: str = "ahead", gh_fails: bool = False):
    """Esegue lo step `snapshot` di deploy.yml con git/gh/node sostituiti da stub."""
    import os
    import subprocess

    bin_dir = tmp_path / "bin"
    bin_dir.mkdir(parents=True)
    calls = tmp_path / "calls.txt"

    def stub(name: str, body: str) -> None:
        path = bin_dir / name
        path.write_text("#!/usr/bin/env bash\n" + body, encoding="utf-8")
        path.chmod(0o755)

    stub("git", f'echo "git $*" >> "{calls}"\n'
                'case "$1" in ls-remote) echo "' + tip + '";; esac\nexit 0\n')
    stub("gh", f'echo "gh $*" >> "{calls}"\n' + ("exit 1\n" if gh_fails else f'echo "{status}"\n'))
    stub("node", f'echo "node $*" >> "{calls}"\nexit 0\n')

    output = tmp_path / "out.txt"
    output.write_text("", encoding="utf-8")
    (tmp_path / "run").mkdir()
    env = {**os.environ,
           "PATH": f"{bin_dir}:{os.environ['PATH']}",
           "INPUT_SHA": input_sha,
           "GITHUB_REPOSITORY": "dataciviclab/data-explorer",
           "GITHUB_OUTPUT": str(output),
           "RUNNER_TEMP": str(tmp_path / "run")}
    done = subprocess.run(["bash", "-e", "-c", _snapshot_step()["run"]],
                          env=env, capture_output=True, text=True)
    return done, calls.read_text() if calls.exists() else "", output.read_text()


def test_lo_step_snapshot_valida_lo_sha_prima_di_confrontarlo(tmp_path):
    # Input non validi (compreso il multiriga): rifiutati senza chiamare il compare.
    for input_sha in ("abc", "A" * 40, "g" * 40, "a" * 41, f"{'a' * 40}\n{'b' * 40}"):
        done, calls, _ = _run_snapshot_step(tmp_path / input_sha.replace("\n", "-"), input_sha=input_sha)
        assert done.returncode == 1, (input_sha, done.stderr)
        assert "gh " not in calls, input_sha
        assert "git fetch" not in calls, input_sha


def test_lo_step_snapshot_usa_la_punta_o_lo_sha_verificato(tmp_path):
    # Nessuno SHA: si usa la punta di `snapshots`, senza compare.
    done, calls, out = _run_snapshot_step(tmp_path / "empty", input_sha="")
    assert done.returncode == 0 and f"sha={'a' * 40}" in out
    # SHA uguale alla punta: nessun compare.
    done, calls, out = _run_snapshot_step(tmp_path / "tip", input_sha="a" * 40)
    assert done.returncode == 0 and "gh " not in calls
    # SHA antenato (compare `ahead`): accettato.
    done, calls, out = _run_snapshot_step(tmp_path / "ancestor", input_sha="b" * 40, status="ahead")
    assert done.returncode == 0 and "gh api" in calls and f"sha={'b' * 40}" in out
    # Compare `behind` o errore dell'API: fermato prima del fetch.
    for name, kwargs in (("behind", {"status": "behind"}), ("errore", {"gh_fails": True})):
        done, calls, _ = _run_snapshot_step(tmp_path / name, input_sha="b" * 40, **kwargs)
        assert done.returncode == 1
        assert "git fetch" not in calls


def test_lo_snapshot_si_pubblica_solo_da_main():
    publish = next(s for s in _steps(_workflow("data.yml"), "snapshot") if s.get("id") == "publish")
    assert 'if [ "${GITHUB_REF:-}" != "refs/heads/main" ]' in publish["run"]


def test_la_verifica_in_ombra_non_esiste_piu():
    assert not (WORKFLOWS / "site-from-snapshot.yml").exists()
