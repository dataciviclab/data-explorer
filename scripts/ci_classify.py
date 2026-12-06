#!/usr/bin/env python3
"""Classificazione di una PR per la CI (U-02, accordo su platform-prototype#4).

Le verifiche offline (lint e test, senza rete) girano sempre. Il **build di
integrazione**, l'unico passo che può leggere dati GCS, gira per qualunque
modifica, **salvo** quando *tutti* i file cambiati stanno nell'allowlist
`.github/ci-offline-allowlist.txt`: un elenco minimo, versionato, con il
motivo scritto riga per riga, di file che non entrano nel build del sito.
Nel dubbio un file non entra nell'allowlist: anche uno script Python può
influire sul sito indirettamente. Diff vuoto o illeggibile = build completo.

Rinomine e cancellazioni: il diff si legge con `--no-renames`, quindi una
rinomina conta come cancellazione del vecchio percorso **e** aggiunta del
nuovo; un file del sito spostato o rimosso porta al build completo anche se
il nuovo percorso è nell'allowlist.

In CI questo script e l'allowlist si prendono dalla **base** della PR (`main`),
non dalla PR: una PR non può allargare l'allowlist e usarla nella stessa run.
In più l'allowlist, questo script e il workflow non sono nell'allowlist, quindi
una PR che li modifica fa sempre il build completo.

Il deploy dopo il merge **non sostituisce** questa validazione preventiva.

Uso::

    python ci_classify.py --base SHA --head SHA [--repo DIR] [--allowlist FILE] [--github-output]
"""

from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ALLOWLIST = ROOT / ".github" / "ci-offline-allowlist.txt"


def load_allowlist(path: Path = ALLOWLIST) -> list[tuple[str, str]]:
    """Righe `pattern  # motivo`. Una riga senza motivo è un errore."""
    entries = []
    for number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        pattern, sep, reason = line.partition("#")
        pattern, reason = pattern.strip(), reason.strip()
        if not sep or not reason:
            raise ValueError(f"{path.name}:{number}: «{pattern}» senza motivo")
        if not pattern or pattern.startswith("/") or ".." in pattern.split("/"):
            raise ValueError(f"{path.name}:{number}: pattern non valido «{pattern}»")
        entries.append((pattern, reason))
    return entries


def _regex(pattern: str) -> re.Pattern:
    """Glob con `**` (qualsiasi livello) e `*` (dentro un solo livello)."""
    out = ""
    i = 0
    while i < len(pattern):
        if pattern.startswith("**", i):
            out += ".*"
            i += 2
        elif pattern[i] == "*":
            out += "[^/]*"
            i += 1
        else:
            out += re.escape(pattern[i])
            i += 1
    return re.compile(f"^{out}$")


def allowed(path: str, entries: list[tuple[str, str]]) -> str | None:
    """Motivo dell'esclusione, o None se il file richiede il build di integrazione."""
    for pattern, reason in entries:
        if _regex(pattern).match(path):
            return reason
    return None


def classify(files: list[str], entries: list[tuple[str, str]]) -> dict:
    """`integration` vero salvo che ogni file stia nell'allowlist."""
    files = sorted({f.strip() for f in files if f.strip()})
    if not files:
        return {"integration": True, "outside": [], "reason": "nessun file cambiato leggibile: build completo"}
    outside = [f for f in files if allowed(f, entries) is None]
    if outside:
        return {"integration": True, "outside": outside, "reason": f"{len(outside)} file fuori allowlist"}
    return {"integration": False, "outside": [], "reason": "tutti i file nell'allowlist: solo verifiche offline"}


def changed_files(base: str, head: str, repo: Path = ROOT) -> list[str]:
    """Percorsi toccati dalla PR, entrambi i lati di ogni rinomina compresi."""
    result = subprocess.run(["git", "-c", "core.quotepath=off", "diff", "--no-renames", "--name-only",
                             f"{base}...{head}"], capture_output=True, text=True, encoding="utf-8",
                            cwd=repo, check=False)
    if result.returncode != 0:
        return []  # diff illeggibile: classify() sceglie il build completo
    return result.stdout.splitlines()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--base", required=True)
    parser.add_argument("--head", required=True)
    parser.add_argument("--repo", type=Path, default=ROOT, help="checkout su cui calcolare il diff")
    parser.add_argument("--allowlist", type=Path, default=ALLOWLIST)
    parser.add_argument("--github-output", action="store_true")
    args = parser.parse_args(argv)
    entries = load_allowlist(args.allowlist)
    result = classify(changed_files(args.base, args.head, args.repo), entries)
    print(f"build di integrazione: {'sì' if result['integration'] else 'no'} ({result['reason']})")
    for path in result["outside"][:30]:
        print(f"  fuori allowlist: {path}")
    if args.github_output:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as handle:
            handle.write(f"integration={'true' if result['integration'] else 'false'}\n")
        summary = os.environ.get("GITHUB_STEP_SUMMARY")
        if summary:
            with open(summary, "a", encoding="utf-8") as handle:
                handle.write(f"### Classificazione della PR\n\n- Build di integrazione: **{'sì' if result['integration'] else 'no'}**"
                             f" ({result['reason']})\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
