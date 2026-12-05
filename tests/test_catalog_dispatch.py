"""Contratto del consumer catalog_updated, verificato senza inviare eventi."""

from pathlib import Path

import yaml


WORKFLOW = Path(__file__).resolve().parents[1] / ".github/workflows/deploy.yml"


def test_catalog_dispatch_refreshes_metadata_before_the_build():
    # BaseLoader preserva la chiave YAML "on" come stringa.
    workflow = yaml.load(WORKFLOW.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    assert "catalog_updated" in workflow["on"]["repository_dispatch"]["types"]

    commands = [
        step["run"] for step in workflow["jobs"]["build"]["steps"] if "run" in step
    ]
    refresh = next(
        index for index, command in enumerate(commands)
        if "cache/data/catalog.json" in command
        and "cache/data/themes.json" in command
        and "for name in catalog themes" in command
        and '>> "$REPORT"' in command
    )
    prefetch = next(
        index for index, command in enumerate(commands)
        if 'scripts/prefetch.py --report "$REPORT"' in command
    )
    cards = next(index for index, command in enumerate(commands) if "npm run cards" in command)
    # Fino al cutover U-02 il deploy usa il percorso con i loader (docs/snapshots.md).
    build = commands.index("npm run build:loaders")
    assert refresh < prefetch < cards < build
