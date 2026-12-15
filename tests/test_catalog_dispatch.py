"""Job dati U-02: giornaliera, eventi e provenienza da `main`.

Dopo il cutover lo snapshot va in produzione: la giornaliera è attiva, gli
eventi sono dichiarati (il loro trigger cross-repository richiede
l'autorizzazione dell'organizzazione, SNAPSHOTS.md §8) e la pubblicazione
avviene solo da `main`.
"""

from pathlib import Path

import yaml


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / ".github" / "workflows" / "data.yml"
DEPLOY = ROOT / ".github" / "workflows" / "deploy.yml"


def _workflow(path: Path) -> dict:
    # BaseLoader conserva la chiave YAML `on` come stringa.
    return yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def _steps(path: Path) -> list[dict]:
    return _workflow(path)["jobs"]["snapshot"]["steps"]


def test_la_giornaliera_e_gli_eventi_sono_attivi():
    on = _workflow(DATA)["on"]
    assert on["schedule"] == [{"cron": "0 4 * * *"}]
    assert set(on["repository_dispatch"]["types"]) == {"catalog_updated", "data_updated"}
    assert set(on) == {"schedule", "repository_dispatch", "workflow_dispatch"}
    build = next(step for step in _steps(DATA) if step.get("id") == "build")
    assert build["env"]["DATASETS"] == "${{ inputs.datasets || github.event.client_payload.datasets }}"


def test_il_job_dati_si_ferma_fuori_da_main_a_inizio_job():
    steps = _steps(DATA)
    assert steps[1]["name"] == "Check branch (snapshot only from main)"
    assert 'refs/heads/main' in steps[1]["run"]
    # Difesa in profondità: anche la pubblicazione controlla il ref.
    publish = next(step for step in steps if step.get("id") == "publish")
    assert 'refs/heads/main' in publish["run"]


def test_il_deploy_valida_lo_sha_manuale_prima_di_confrontarlo():
    deploy = _workflow(DEPLOY)["jobs"]["build"]["steps"]
    step = next(s for s in deploy if s.get("id") == "snapshot")
    assert '[[ ! "$INPUT_SHA" =~ ^[0-9a-f]{40}$ ]]' in step["run"]
