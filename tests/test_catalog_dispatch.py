"""Contratto dei dispatch catalog_updated/data_updated (U-02, dopo il cutover).

Dopo il cutover i dispatch cross-repository non rifanno più il sito: rigenerano
lo snapshot dati (`data.yml`). Il deploy (`deploy.yml`) compila solo dallo
snapshot, senza loader.
"""

from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".github" / "workflows" / "data.yml"
DEPLOY = ROOT / ".github" / "workflows" / "deploy.yml"


def _workflow(path):
    # BaseLoader preserva la chiave YAML "on" come stringa.
    return yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def test_catalog_dispatch_rigenera_lo_snapshot_dati():
    workflow = _workflow(DATA)
    assert set(workflow["on"]["repository_dispatch"]["types"]) == {"catalog_updated", "data_updated"}
    build = next(s for s in workflow["jobs"]["snapshot"]["steps"] if s.get("id") == "build")
    assert build["env"]["DATASETS"] == "${{ inputs.datasets || github.event.client_payload.datasets }}"


def test_il_deploy_compila_solo_dallo_snapshot():
    workflow = _workflow(DEPLOY)
    assert "repository_dispatch" not in workflow["on"]
    build = next(
        s for s in workflow["jobs"]["build"]["steps"]
        if s.get("name") == "Build site from snapshot (no loaders)"
    )
    assert "npm run build" in build["run"] and "build:loaders" not in build["run"]
