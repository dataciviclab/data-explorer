"""Registro della serie in ombra senza deploy (U-02).

- deploy.yml non rifà il deploy per un commit che tocca solo il registro
  (`docs/shadow-series.json`);
- una PR che tocca solo il registro fa soltanto le verifiche offline.

Dopo il cutover il workflow di verifica `site-from-snapshot.yml` non esiste più:
il deploy compila direttamente dallo snapshot (`deploy.yml`).
"""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import ci_classify  # noqa: E402

REGISTRO = "docs/shadow-series.json"


def _workflow(name: str) -> dict:
    return yaml.safe_load((ROOT / ".github/workflows" / name).read_text(encoding="utf-8"))


def _on(workflow: dict) -> dict:
    return workflow.get("on", workflow.get(True))


def test_deploy_ignora_solo_il_registro():
    deploy = _workflow("deploy.yml")
    assert _on(deploy)["push"] == {"branches": ["main"], "paths-ignore": [REGISTRO]}


def test_una_pr_che_tocca_solo_il_registro_fa_solo_verifiche_offline():
    result = ci_classify.classify([REGISTRO], ci_classify.load_allowlist())
    assert result["integration"] is False
