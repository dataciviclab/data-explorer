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
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
from pathlib import Path
from typing import Callable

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


def candidates() -> list[list[str]]:
    uid, gid = os.getuid(), os.getgid()  # type: ignore[attr-defined]
    return [
        ["unshare", "--net", "--map-root-user", "--"],
        ["sudo", "-n", "--preserve-env", "unshare", "--net", "--",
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


def main(argv: list[str] | None = None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    if not argv:
        print(__doc__)
        return 2
    command = argv[0]
    if command == "status":
        print(inside_status())
        return 0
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
