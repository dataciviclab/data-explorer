#!/usr/bin/env python3
"""Esegue un data loader redigendo gli URL firmati da stderr e traceback.

Punto unico di esecuzione per i loader Python di Data Explorer:
- ``scripts/prefetch.py`` lo invoca per ogni loader in parallelo;
- Observable Framework lo usa tramite ``interpreters[".py"]`` generato da
  ``scripts/generate-config.mjs`` (build e ``readLoaderData``).

stdout resta il JSON del loader, invariato. stderr viene catturato e riscritto
solo dopo la redazione: un errore DuckDB che cita l'URL firmato non può finire
nei log pubblici di Actions né nel terminale.
"""

from __future__ import annotations

import contextlib
import io
import runpy
import sys
import traceback
from pathlib import Path


def _require_loader_path(argv: list[str]) -> Path:
    if len(argv) != 2:
        raise SystemExit("uso: run_loader.py <loader.json.py>")
    path = Path(argv[1]).resolve()
    if not path.is_file():
        raise SystemExit(f"loader non trovato: {path}")
    return path


def _emit_redacted(text: str, stream: io.TextIOBase) -> None:
    if not text:
        return
    from lab_connectors.http import redact_urls  # noqa: PLC0415

    stream.write(redact_urls(text))
    stream.flush()


def main(argv: list[str] | None = None) -> int:
    """Esegue il loader e restituisce il suo exit code."""
    args = list(sys.argv if argv is None else argv)
    try:
        loader_path = _require_loader_path(args)
    except SystemExit as exc:
        print(str(exc), file=sys.stderr)
        return 2 if exc.code != 0 else 0

    real_stderr = sys.stderr
    captured = io.StringIO()
    old_argv = sys.argv
    sys.argv = [str(loader_path)]
    parent = str(loader_path.parent)
    if parent in sys.path:
        sys.path.remove(parent)
    sys.path.insert(0, parent)
    try:
        with contextlib.redirect_stderr(captured):
            runpy.run_path(str(loader_path), run_name="__main__")
    except SystemExit as exc:
        _emit_redacted(captured.getvalue(), real_stderr)
        code = exc.code
        if code is None:
            return 0
        if isinstance(code, int):
            return code
        _emit_redacted(str(code) + "\n", real_stderr)
        return 1
    except BaseException as exc:  # include KeyboardInterrupt? no: solo errori loader
        if isinstance(exc, KeyboardInterrupt):
            _emit_redacted(captured.getvalue(), real_stderr)
            raise
        _emit_redacted(captured.getvalue(), real_stderr)
        text = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__))
        _emit_redacted(text, real_stderr)
        return 1
    else:
        _emit_redacted(captured.getvalue(), real_stderr)
        return 0
    finally:
        sys.argv = old_argv


if __name__ == "__main__":
    raise SystemExit(main())
