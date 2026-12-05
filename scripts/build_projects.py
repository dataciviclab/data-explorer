#!/usr/bin/env python3
"""Genera i progetti pubblici da ACB (topic_index v8).

Un progetto = un repo del Lab con role ``dati``. Niente pagine scritte a mano:
questo script produce

  src/data/projects.json      dati (KPI, dataset, schede collegate) — artefatto
  src/progetti/<slug>.md      titolo/meta/prosa statici — artefatto
  src/progetti/index.md       indice (sorgente, NON viene toccato)

Le pagine generate sono gitignored. `ensure-projects.mjs` le rigenera se
mancano, così build/dev funzionano da un clone pulito.

Uso:
  python scripts/build_projects.py            # scrive gli artefatti
  python scripts/build_projects.py --dry-run  # stampa il piano, non scrive
"""

from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "src", "data"))

from _projects import (  # noqa: E402
    GENERATED_MARKER,
    INDEX_PAGE,
    PROJECTS_DIR,
    build_page,
    build_projects,
    load_overrides,
)
from _registry import load_registry  # noqa: E402

OVERRIDES_DIR = os.path.join(ROOT, "catalog", "projects")
PROJECTS_JSON = os.path.join(ROOT, "src", "data", "projects.json")
PAGES_DIR = os.path.join(ROOT, PROJECTS_DIR)


def site_url() -> str:
    """Dominio pubblico dal CNAME (unica fonte: static/CNAME)."""
    try:
        with open(os.path.join(ROOT, "static", "CNAME"), encoding="utf-8") as handle:
            host = handle.read().strip()
    except OSError:
        host = ""
    return f"https://{host}" if host else ""


def clean_generated_pages() -> None:
    """Rimuove le pagine generate in precedenza, preservando l'indice."""
    if not os.path.isdir(PAGES_DIR):
        return
    for name in os.listdir(PAGES_DIR):
        if not name.endswith(".md") or name == INDEX_PAGE:
            continue
        path = os.path.join(PAGES_DIR, name)
        try:
            with open(path, encoding="utf-8") as handle:
                head = "".join(handle.readline() for _ in range(12))
        except OSError:
            continue
        if GENERATED_MARKER in head:
            os.remove(path)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="non scrivere file")
    args = parser.parse_args()

    registry = load_registry()
    overrides = load_overrides(OVERRIDES_DIR)
    projects = build_projects(registry, overrides)
    site = site_url()

    print(
        f"{len(projects)} progetti, "
        f"{sum(p['n_datasets'] for p in projects)} dataset, "
        f"{sum(p['n_published'] for p in projects)} pubblicati"
    )
    if args.dry_run:
        for project in projects:
            print(f"  /progetti/{project['slug']} — {project['n_datasets']} dataset")
        return

    os.makedirs(PAGES_DIR, exist_ok=True)
    clean_generated_pages()

    with open(PROJECTS_JSON, "w", encoding="utf-8") as handle:
        json.dump(
            {"generated_at": registry.get("updated_at"), "projects": projects},
            handle,
            ensure_ascii=False,
        )

    for project in projects:
        path = os.path.join(PAGES_DIR, f"{project['slug']}.md")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(build_page(project, site))

    print(f"OK: projects.json + {len(projects)} pagine in {PROJECTS_DIR}/")


if __name__ == "__main__":
    main()
