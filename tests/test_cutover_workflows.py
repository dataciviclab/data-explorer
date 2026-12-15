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


def test_lo_sha_manuale_del_deploy_appartiene_alla_storia_di_snapshots():
    step = next(s for s in _steps(_workflow("deploy.yml"), "build") if s.get("id") == "snapshot")
    assert "compare/${INPUT_SHA}...${tip}" in step["run"]
    assert "non appartiene alla storia di snapshots" in step["run"]


def test_lo_snapshot_si_pubblica_solo_da_main():
    data = _workflow("data.yml")
    assert set(data["on"]) == {"workflow_dispatch"}
    publish = next(s for s in _steps(data, "snapshot") if s.get("id") == "publish")
    assert 'if [ "${GITHUB_REF:-}" != "refs/heads/main" ]' in publish["run"]


def test_la_verifica_in_ombra_non_esiste_piu():
    assert not (WORKFLOWS / "site-from-snapshot.yml").exists()
