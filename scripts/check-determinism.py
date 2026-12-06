#!/usr/bin/env python3
"""Verifica che i loader producano lo stesso output a ogni esecuzione.

Un loader non deterministico non è un difetto cosmetico: l'output è un artefatto
di build, e «l'output è identico» è il criterio con cui si confrontano due build
(e, con gli snapshot, due pubblicazioni). Un `ORDER BY` su una misura senza
tiebreaker basta a renderlo instabile: i pareggi vengono risolti dal motore in
modo arbitrario.

Uso::

    python scripts/check-determinism.py                      # solo i loader indicati sotto
    python scripts/check-determinism.py camera-deputati ...  # quelli indicati
    python scripts/check-determinism.py --all                # tutti (lento: rete + GCS)
    python scripts/check-determinism.py --runs 3             # più esecuzioni per loader

Exit code 0 se tutti stabili, 1 se almeno uno diverge.
"""

from __future__ import annotations

import argparse
import hashlib
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "src" / "data"

#: Loader con ordinamenti su misure: sono quelli dove un pareggio produce output
#: diverso. Si eseguono per default perché costa poco e sono il caso fragile.
DEFAULT = (
    "camera-deputati", "fts-eu-grants", "pnrr-gare",
    # U-02, fase in ombra: pareggi e somme DOUBLE in ordine fisso
    "attivita-aula", "bdap-spese-stato", "mef-partecipazioni",
    "pnrr-progetti", "rna-aiuti-stato", "voti-deputati",
)

#: Un loader che legge GCS può metterci minuti: oltre, è un problema da vedere.
TIMEOUT_S = 600


def loaders(names: list[str] | None = None) -> list[Path]:
    """Percorsi dei loader da verificare."""
    if names:
        return [DATA / f"{name}.json.py" for name in names]
    return [DATA / f"{name}.json.py" for name in DEFAULT]


def digest(loader: Path) -> str:
    """sha256 dell'output del loader; solleva se il loader fallisce."""
    try:
        result = subprocess.run(
            [sys.executable, str(loader)],
            capture_output=True,
            cwd=ROOT,
            check=False,
            timeout=TIMEOUT_S,
        )
    except subprocess.TimeoutExpired as exc:
        raise RuntimeError(f"{loader.name}: oltre {TIMEOUT_S}s") from exc
    if result.returncode != 0:
        raise RuntimeError(f"{loader.name}: exit {result.returncode}\n{result.stderr.decode()[-800:]}")
    # Un loader che stampa zero byte è "stabile" e inutile: lo si segnala come errore.
    if not result.stdout.strip():
        raise RuntimeError(f"{loader.name}: output vuoto")
    return hashlib.sha256(result.stdout).hexdigest()


def main(argv: list[str] | None = None) -> int:
    """Esegue i loader più volte e confronta le impronte."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("names", nargs="*", help="slug del loader (default: i più fragili)")
    parser.add_argument("--all", action="store_true", help="tutti i loader di src/data")
    parser.add_argument(
        "--runs",
        type=int,
        default=2,
        help="esecuzioni per loader (minimo 2: con una sola qualsiasi loader risulta stabile)",
    )
    args = parser.parse_args(argv)
    if args.runs < 2:
        parser.error("--runs deve essere >= 2: con una sola esecuzione non c'è confronto")

    if args.all:
        targets = sorted(DATA.glob("*.json.py"))
    else:
        targets = loaders(args.names or None)

    unstable: list[str] = []
    for loader in targets:
        try:
            prints = {digest(loader) for _ in range(args.runs)}
        except RuntimeError as exc:
            print(f"ERRORE  {loader.name}: {exc}")
            unstable.append(loader.name)
            continue
        if len(prints) == 1:
            print(f"stabile  {loader.name}  {next(iter(prints))[:12]}")
        else:
            print(f"INSTABILE  {loader.name}  {len(prints)} impronte diverse su {args.runs} run")
            unstable.append(loader.name)

    print()
    if unstable:
        print(f"{len(unstable)} loader non deterministici: {', '.join(unstable)}")
        return 1
    print(f"{len(targets)} loader stabili su {args.runs} esecuzioni.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
