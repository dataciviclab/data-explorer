#!/usr/bin/env python3
"""Esegue un comando senza rete, con l'isolamento verificato (U-02, CI).

Le verifiche offline della CI (test) girano in un namespace di rete vuoto del
sistema operativo, così nessun test può leggere GCS, nemmeno per errore. Prima
del comando si verifica l'isolamento **dentro** il namespace: nessuna
interfaccia oltre `lo` e risoluzione DNS impossibile. Se l'isolamento non è
disponibile o non è verificato, il comando non parte e il job fallisce.

Prefissi, in ordine: `unshare --net --map-root-user` (senza privilegi, Linux e
WSL), poi `sudo -n unshare --net` + `setpriv` (runner GitHub Ubuntu, dove
AppArmor limita i namespace senza privilegi). Rischio operativo accettato con
Gabri: se un'immagine del runner cambia comportamento, il job fallisce
(fail-closed).

Uso::

    python scripts/ci_offline.py probe               # verifica l'isolamento, nient'altro
    python scripts/ci_offline.py run -- CMD [ARG…]   # CMD senza rete
    python scripts/ci_offline.py check-sources requirements.txt

Preparazione (fuori dal namespace, con rete). L'installazione delle
dipendenze non esegue codice dei pacchetti con la rete attiva, salvo i
sorgenti dell'organizzazione:
- npm: `npm ci --ignore-scripts`, poi `npm rebuild --offline` qui dentro, senza
  rete (gli script di installazione girano isolati; oggi solo esbuild, che
  verifica il binario della piattaforma già installato);
- Python: `PIP_ONLY_BINARY=:all:`, quindi da PyPI solo wheel, che non eseguono
  codice all'installazione; `check-sources` rifiuta ogni dipendenza da URL o
  percorso: lab-connectors si installa da PyPI come wheel a versione fissata.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path
from typing import Callable

from packaging.requirements import InvalidRequirement, Requirement

ISOLATED = "ISOLATO"


def inside_status(net_dev: str | None = None, resolve: Callable[[str], object] | None = None) -> str:
    """Stato di rete del processo corrente: ISOLATO o il motivo per cui non lo è."""
    if net_dev is None:
        net_dev = Path("/proc/net/dev").read_text(encoding="utf-8")
    names = [line.split(":")[0].strip() for line in net_dev.splitlines()[2:] if ":" in line]
    up = [name for name in names if name and name != "lo"]
    try:
        (resolve or (lambda host: socket.getaddrinfo(host, 443)))("storage.googleapis.com")
        dns = True
    except OSError:
        dns = False
    if not up and not dns:
        return ISOLATED
    return f"NON ISOLATO interfacce={up} dns={dns}"


# Nel namespace nuovo l'interfaccia di loopback è spenta: la si accende (solo
# `lo`, nessuna rete verso l'esterno) prima di cedere i privilegi, così i test
# che usano un server locale su 127.0.0.1 funzionano. Se `ip` manca, si
# prosegue: l'isolamento non cambia, e quei test falliscono in modo visibile.
LOOPBACK_UP = ["sh", "-c", 'ip link set lo up 2>/dev/null || true; exec "$@"', "sh"]


def candidates() -> list[list[str]]:
    uid, gid = os.getuid(), os.getgid()  # type: ignore[attr-defined]
    return [
        ["unshare", "--net", "--map-root-user", "--", *LOOPBACK_UP],
        ["sudo", "-n", "--preserve-env", "unshare", "--net", "--", *LOOPBACK_UP,
         "setpriv", f"--reuid={uid}", f"--regid={gid}", "--init-groups", "--"],
    ]


def isolation_prefix(options: list[list[str]] | None = None, probe: Callable[[list[str]], str] | None = None) -> list[str]:
    """Il primo prefisso che isola davvero; altrimenti RuntimeError (fail-closed)."""
    if os.name != "posix" or not Path("/proc/net/dev").exists():
        raise RuntimeError("isolamento di rete disponibile solo su Linux")

    def default(prefix: list[str]) -> str:
        command = prefix + ["env", f"PATH={os.environ.get('PATH', '')}", sys.executable, "-I", str(Path(__file__).resolve()), "status"]
        try:
            out = subprocess.run(command, capture_output=True, text=True, timeout=30, check=False)
        except (OSError, subprocess.TimeoutExpired) as exc:
            return f"errore: {exc}"
        return out.stdout.strip() or out.stderr.strip()[-200:]

    attempts = []
    for prefix in options if options is not None else candidates():
        outcome = (probe or default)(prefix)
        if outcome == ISOLATED:
            return prefix
        attempts.append(f"{' '.join(prefix[:3])}…: {outcome}")
    raise RuntimeError("nessun isolamento di rete verificato (" + "; ".join(attempts) + ")")


_ARCHIVES = (".whl", ".tar.gz", ".tar.bz2", ".tgz", ".zip")


def check_sources(text: str) -> list[str]:
    """Righe di requirements non ammesse prima dell'installazione con rete.

    Validazione **positiva**: ogni riga deve essere un requisito PEP 508 valido
    (`packaging.requirements.Requirement`) con nome, extra, specificatori e
    marker, e **senza** URL. Così sono rifiutati per costruzione i riferimenti
    diretti (`nome @ …`), i percorsi locali (anche senza `./`), gli URL con o
    senza `://` e ogni sintassi non riconosciuta, invece di elencare le forme
    proibite. Opzioni pip e continuazioni di riga sono rifiutate esplicitamente.
    """
    problems = []
    for number, raw in enumerate(text.splitlines(), start=1):
        line = raw.split(" #", 1)[0].strip()
        if not line or line.startswith("#"):
            continue
        if line.endswith("\\"):
            problems.append(f"riga {number}: continuazione di riga non ammessa «{line}»")
            continue
        if line.startswith("-"):
            problems.append(f"riga {number}: opzione non ammessa «{line}»")
            continue
        if line.lower().endswith(_ARCHIVES):
            problems.append(f"riga {number}: archivio locale non ammesso «{line}»")
            continue
        try:
            requirement = Requirement(line)
        except InvalidRequirement:
            problems.append(f"riga {number}: requisito non valido «{line}»")
            continue
        if requirement.url:
            problems.append(f"riga {number}: riferimento diretto o URL non ammesso «{line}»")
    return problems


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if not argv:
        print(__doc__)
        return 2
    command = argv[0]
    if command == "status":
        print(inside_status())
        return 0
    if command == "check-sources":
        problems = []
        for name in argv[1:] or ["requirements.txt"]:
            path = Path(name)
            if path.exists():
                problems += [f"{name}: {p}" for p in check_sources(path.read_text(encoding="utf-8"))]
        for problem in problems:
            print(f"✗ {problem}", file=sys.stderr)
        if not problems:
            print("✓ dipendenze: solo nomi da PyPI (solo wheel)")
        return 1 if problems else 0
    if command == "inside":
        # Nel namespace: si riverifica, poi si esegue il comando.
        status = inside_status()
        if status != ISOLATED:
            print(f"✗ isolamento non verificato: {status}", file=sys.stderr)
            return 3
        target = argv[2:] if argv[1:2] == ["--"] else argv[1:]
        os.execvp(target[0], target)
    try:
        prefix = isolation_prefix()
    except RuntimeError as exc:
        print(f"✗ {exc}", file=sys.stderr)
        return 3
    if command == "probe":
        print(f"✓ isolamento verificato con: {' '.join(prefix[:4])}")
        return 0
    if command == "run":
        target = argv[2:] if argv[1:2] == ["--"] else argv[1:]
        if not target:
            print("uso: run -- CMD [ARG…]", file=sys.stderr)
            return 2
        executable = shutil.which(target[0]) or target[0]
        full = prefix + ["env", f"PATH={os.environ.get('PATH', '')}", sys.executable, "-I", str(Path(__file__).resolve()),
                         "inside", "--", executable, *target[1:]]
        return subprocess.run(full, check=False).returncode
    print(f"comando sconosciuto: {command}", file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main())
