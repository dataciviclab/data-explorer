#!/usr/bin/env python3
"""Pre-flight del traffico GCS del job dati (U-02, P5).

Prima di eseguire i loader, `snapshot.py build` chiede qui il **tetto** del
traffico della run, senza scaricare dati:

1. **File letti da ogni loader.** Ogni loader gira in un processo separato con
   una connessione DuckDB *finta*, che registra i parquet nominati nelle query
   e restituisce risultati vuoti. Non si legge nessun dato; restano le sole
   letture di metadati che il loader fa già (registry, HEAD di esistenza,
   elenco di un glob). Se il loader si interrompe prima della fine, ai file
   registrati si aggiungono, per prudenza, tutti i file dei dataset e dei mart
   che il loader nomina (stima conservativa, segnalata).
2. **Schede.** Le schede da rigenerare (stessa regola di `build_cards.py`:
   `--force`, `--only`, fingerprint cambiato) e i loro mart.
3. **Dimensioni.** Una `HEAD` per file (`Content-Length`), con lo User-Agent
   del job (`DCL_CLIENT_NAME`), così il pre-flight si riconosce nei log.

Il tetto si somma **per coppia loader-file**, non per file unico: ogni loader è
un processo separato e rilegge lo stesso parquet (accordo con Gabri,
platform-prototype#4). È un limite superiore: DuckDB legge solo colonne e row
group necessari.

- **Tetto incrementale:** i soli loader invalidati della run e le schede da
  rigenerare. Oltre `--limit-bytes` (predefinito 1 GB, soglia provvisoria fino
  alla ritaratura dopo le sette esecuzioni in ombra) la run si ferma prima di
  scaricare: guardia fail-closed.
- **Tetto del full:** la stessa somma su tutti i loader e tutte le schede del
  perimetro corrente, ricalcolata a ogni run: cresce con i dataset, quindi non
  è una soglia fissa e non produce falsi NO-GO.

Fail-closed: una dimensione non verificabile (errore di rete, risposta senza
`Content-Length`) su un file della run incrementale ferma la run. Un file
inesistente (404) vale 0 byte con un avviso: il loader fallirà da solo.

Il consuntivo (byte davvero scaricati) arriva dopo, dai log GCS
(`logs_report.py --run <run_id>`, a cura di Gabri): finché non c'è, l'esito P5
della run resta **pendente** anche se il pre-flight è verde.

Uso::

    python scripts/egress_preflight.py --loaders a,b [--all-loaders] [--cards-base FILE]
        [--cards-full | --cards-only x,y] [--limit-bytes N] [--out FILE]
    python scripts/egress_preflight.py --record LOADER     # interno: un processo per loader
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import re
import runpy
import subprocess
import sys
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Iterable

ROOT = Path(__file__).resolve().parents[1]
LOADERS_DIR = ROOT / "src" / "data"
GCS = "https://storage.googleapis.com/"
DEFAULT_LIMIT = 1_000_000_000  # 1 GB, provvisorio (P5)
_URL = re.compile(r"(?:https://storage\.googleapis\.com/|gs://)[^'\"\]\s,)]+")
RECORD_TIMEOUT_S = 180


def to_https(url: str) -> str:
    return GCS + url[len("gs://"):] if url.startswith("gs://") else url


# ── 1. File letti da un loader, senza leggere dati ──────────────────────────


class _Relation:
    description: list = []

    def fetchall(self) -> list:
        return []

    def fetchone(self) -> None:
        return None


class _RecordingConnection:
    def __init__(self, seen: set[str]) -> None:
        self.seen = seen

    def sql(self, query: str, *args, **kwargs) -> _Relation:
        self.seen.update(to_https(url) for url in _URL.findall(str(query)))
        return _Relation()

    execute = sql


def record(name: str) -> dict:
    """Esegue il loader con una connessione che registra e non legge.

    Gira in un processo dedicato (`--record`): le sostituzioni non toccano il
    processo di `snapshot.py`.
    """
    seen: set[str] = set()

    @contextlib.contextmanager
    def connect(*args, **kwargs):
        yield _RecordingConnection(seen)

    import duckdb  # noqa: PLC0415
    import lab_connectors.duckdb as duckdb_connectors  # noqa: PLC0415

    def forbidden(*args, **kwargs):
        raise RuntimeError("pre-flight P5: lettura di dati vietata durante la registrazione")

    # Ogni via verso una connessione vera è chiusa: la funzione condivisa, i
    # nomi già importati negli helper (`from ... import safe_connect` lega il
    # nome all'import) e `duckdb.connect` stesso. Un loader che aprisse una
    # connessione per un'altra strada fallisce invece di leggere dati.
    duckdb_connectors.safe_connect = connect
    duckdb.connect = forbidden
    os.chdir(ROOT)
    sys.path.insert(0, str(LOADERS_DIR))
    for helper in ("_util", "_views"):
        module = sys.modules.get(helper)
        if module is None:
            try:
                module = __import__(helper)
            except Exception:  # noqa: BLE001 — helper assente: nessun nome da sostituire
                continue
        if hasattr(module, "safe_connect"):
            module.safe_connect = connect
    error = None
    with contextlib.redirect_stdout(io.StringIO()):
        try:
            runpy.run_path(str(LOADERS_DIR / f"{name}.json.py"), run_name="__main__")
        except SystemExit as exc:
            if exc.code not in (0, None):
                error = f"exit {exc.code}"
        except Exception as exc:  # noqa: BLE001 — risultati vuoti: il loader può fermarsi prima della fine
            error = f"{type(exc).__name__}: {exc}"
    return {"urls": sorted(seen), "complete": error is None, "error": error}


def record_loaders(names: Iterable[str], workers: int = 8,
                   runner: Callable[[str], dict] | None = None) -> dict[str, dict]:
    """File letti da ciascun loader (un processo per loader)."""

    def run(name: str) -> dict:
        if runner:
            return runner(name)
        try:
            result = subprocess.run(
                [sys.executable, str(Path(__file__).resolve()), "--record", name],
                capture_output=True, cwd=ROOT, timeout=RECORD_TIMEOUT_S, check=False,
            )
        except subprocess.TimeoutExpired:
            return {"urls": [], "complete": False, "error": f"oltre {RECORD_TIMEOUT_S}s"}
        try:
            return json.loads(result.stdout.decode("utf-8").strip().splitlines()[-1])
        except (IndexError, ValueError):
            return {"urls": [], "complete": False, "error": result.stderr.decode("utf-8", "replace")[-300:]}

    names = sorted(set(names))
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        return dict(zip(names, pool.map(run, names)))


# ── Stima conservativa per un loader interrotto ─────────────────────────────

_REF = r"(?<![A-Za-z0-9_-]){ref}(?![A-Za-z0-9_-])"


def mentioned(text: str, datasets: list[dict]) -> tuple[list[dict], list[str]]:
    """Dataset (per slug o url_slug) e mart (per nome) citati nel testo del loader."""
    found, marts = [], set()
    for entry in datasets:
        refs = {entry.get("slug"), entry.get("url_slug")} - {None, ""}
        if any(re.search(_REF.format(ref=re.escape(ref)), text) for ref in refs):
            found.append(entry)
            marts.update(entry.get("mart_refs") or [])
        for mart in entry.get("mart_refs") or []:
            if re.search(_REF.format(ref=re.escape(mart)), text):
                marts.add(mart)
    return found, sorted(marts)


def dataset_files(entry: dict) -> list[str]:
    """Tutti i parquet clean del dataset: ogni partizione dichiarata."""
    path = (entry.get("location") or {}).get("path") or ""
    if not path.startswith("gs://"):
        return []
    if "*" in path:
        years = sorted(str(y) for y in (entry.get("partitions") or {}) if str(y).isdigit())
        return [to_https(path.replace("*", year)) for year in years]
    return [to_https(path)]


# ── 2. Schede da rigenerare ─────────────────────────────────────────────────


def card_marts(cards_base: Path | None, *, full: bool, only: Iterable[str]) -> dict[str, list[str]]:
    """Schede che `build_cards.py` ricostruirà (stessa regola) → mart che leggono."""
    sys.path.insert(0, str(ROOT / "scripts"))
    sys.path.insert(0, str(LOADERS_DIR))
    import build_cards  # noqa: PLC0415

    datasets, by_slug = build_cards._catalog()  # noqa: SLF001 — stessa fonte del produttore
    specs, errors = build_cards.load_specs(by_slug)
    if errors:
        raise RuntimeError(f"schede non valide: {errors[:3]}")
    previous = build_cards.load_cards(cards_base) if cards_base else {}
    producer = build_cards.producer_version()
    only = frozenset(only)
    planned: dict[str, list[str]] = {}
    for slug, spec in sorted(specs.items()):
        entry = by_slug[slug]
        fingerprint = build_cards.card_fingerprint(entry, build_cards._spec_text(entry), producer=producer)  # noqa: SLF001
        cached = previous.get(entry["url_slug"])
        forced = full or slug in only or entry["url_slug"] in only
        if forced or not (isinstance(cached, dict) and cached.get("fingerprint") == fingerprint):
            planned[entry["url_slug"]] = build_cards._marts_used(spec)  # noqa: SLF001
    return planned


def mart_files(mart: str) -> list[str]:
    sys.path.insert(0, str(LOADERS_DIR))
    from _views import mart_urls  # noqa: PLC0415

    return [to_https(url) for url in mart_urls(mart)]


# ── 3. Dimensioni via HEAD ──────────────────────────────────────────────────


def head_size(url: str) -> int | None:
    """`Content-Length` dell'oggetto; 0 se non esiste; None se non verificabile."""
    agent = f"{os.environ.get('DCL_CLIENT_NAME') or 'dcl-unknown/0'} egress-preflight"
    request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": agent})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:  # noqa: S310 — solo URL GCS pubblici
            length = response.headers.get("Content-Length")
            return int(length) if length is not None else None
    except urllib.error.HTTPError as exc:
        return 0 if exc.code == 404 else None
    except (urllib.error.URLError, TimeoutError, ValueError):
        return None


def sizes(urls: Iterable[str], head: Callable[[str], int | None] = head_size, workers: int = 16) -> dict[str, int | None]:
    urls = sorted(set(urls))
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        return dict(zip(urls, pool.map(head, urls)))


# ── Tetto per coppia consumatore-file ───────────────────────────────────────


@dataclass
class Estimate:
    """Coppie (consumatore, file) e note di stima."""

    pairs: dict[str, list[str]] = field(default_factory=dict)
    conservative: list[str] = field(default_factory=list)


def loader_pairs(recorded: dict[str, dict], datasets: list[dict], texts: dict[str, str]) -> Estimate:
    estimate = Estimate()
    for name, result in sorted(recorded.items()):
        urls = set(result.get("urls") or [])
        if not result.get("complete"):
            found, marts = mentioned(texts.get(name, ""), datasets)
            for entry in found:
                urls.update(dataset_files(entry))
            for mart in marts:
                try:
                    urls.update(mart_files(mart))
                except Exception as exc:  # noqa: BLE001
                    raise RuntimeError(f"{name}: stima conservativa impossibile per il mart {mart}: {exc}") from exc
            estimate.conservative.append(f"{name} ({result.get('error')})")
        estimate.pairs[f"loader:{name}"] = sorted(urls)
    return estimate


def total(pairs: dict[str, list[str]], known: dict[str, int | None]) -> tuple[int, list[str], list[str]]:
    """Somma per coppia; file a 0 byte (assenti) e file non verificabili."""
    bytes_, missing, unknown = 0, set(), set()
    for urls in pairs.values():
        for url in urls:
            size = known.get(url)
            if size is None:
                unknown.add(url)
            elif size == 0:
                missing.add(url)
            else:
                bytes_ += size
    return bytes_, sorted(missing), sorted(unknown)


def evaluate(incremental: dict[str, list[str]], full: dict[str, list[str]], known: dict[str, int | None],
             *, limit: int, conservative: list[str]) -> dict:
    """Esito del pre-flight. `ok` falso = la run non deve scaricare dati."""
    inc_bytes, inc_missing, inc_unknown = total(incremental, known)
    full_bytes, _, full_unknown = total(full, known)
    by_consumer = sorted(((sum(known.get(u) or 0 for u in urls), name, len(urls))
                          for name, urls in incremental.items()), reverse=True)
    errors = []
    if inc_unknown:
        errors.append(f"dimensione non verificabile per {len(inc_unknown)} file della run (fail-closed)")
    if inc_bytes > limit:
        errors.append(f"tetto incrementale {inc_bytes / 1e9:.3f} GB oltre la soglia {limit / 1e9:.3f} GB")
    return {
        "ok": not errors,
        "errors": errors,
        "limit_bytes": limit,
        "incremental": {
            "bytes": inc_bytes,
            "pairs": sum(len(urls) for urls in incremental.values()),
            "consumers": [{"name": n, "bytes": b, "files": f} for b, n, f in by_consumer],
            "missing": inc_missing,
            "unknown": inc_unknown,
        },
        "full_dynamic": {
            "bytes": full_bytes,
            "pairs": sum(len(urls) for urls in full.values()),
            "consumers": len(full),
            "unknown": len(full_unknown),
        },
        "conservative_estimates": conservative,
        "p5": "pendente",  # il consuntivo arriva dai log GCS (logs_report.py)
    }


def summary_markdown(result: dict) -> str:
    inc, full = result["incremental"], result["full_dynamic"]
    lines = [
        "### Pre-flight traffico GCS (P5)",
        "",
        f"- Esito: **{'verde' if result['ok'] else 'NO-GO'}**; consuntivo P5: **pendente** (log GCS, giorno successivo)",
        f"- Tetto incrementale: **{inc['bytes'] / 1e6:.1f} MB** su {inc['pairs']} coppie loader-file "
        f"(soglia provvisoria {result['limit_bytes'] / 1e9:.1f} GB)",
        f"- Tetto del full dinamico: {full['bytes'] / 1e6:.1f} MB su {full['pairs']} coppie "
        f"({full['consumers']} consumatori)",
    ]
    for message in result["errors"]:
        lines.append(f"- ✗ {message}")
    if result["conservative_estimates"]:
        lines.append(f"- Stime conservative: {', '.join(result['conservative_estimates'])}")
    if inc["missing"]:
        lines.append(f"- File assenti (0 byte): {len(inc['missing'])}")
    top = [c for c in inc["consumers"] if c["bytes"]][:10]
    if top:
        lines += ["", "| Consumatore | MB | File |", "|---|---:|---:|"]
        lines += [f"| {c['name']} | {c['bytes'] / 1e6:.1f} | {c['files']} |" for c in top]
    return "\n".join(lines) + "\n"


# ── Orchestrazione (usata da snapshot.py build) ─────────────────────────────


def preflight(invalidated: Iterable[str], all_loaders: Iterable[str], *, cards_base: Path | None,
              cards_full: bool, cards_only: Iterable[str], limit: int = DEFAULT_LIMIT,
              recorder: Callable[[Iterable[str]], dict[str, dict]] | None = None,
              head: Callable[[str], int | None] = head_size,
              cards_planner: Callable[..., dict[str, list[str]]] | None = None,
              mart_lister: Callable[[str], list[str]] | None = None,
              datasets: list[dict] | None = None) -> dict:
    """Tetto incrementale e full dinamico per coppia; guardia sulla soglia."""
    invalidated = sorted(set(invalidated))
    all_loaders = sorted(set(all_loaders))
    if datasets is None:
        sys.path.insert(0, str(LOADERS_DIR))
        from _registry import build_catalog, load_registry  # noqa: PLC0415

        datasets = build_catalog(load_registry())["datasets"]
    texts = {n: (LOADERS_DIR / f"{n}.json.py").read_text(encoding="utf-8")
             for n in all_loaders if (LOADERS_DIR / f"{n}.json.py").exists()}
    recorded = (recorder or record_loaders)(all_loaders)
    loaders = loader_pairs(recorded, datasets, texts)
    planner = cards_planner or card_marts
    lister = mart_lister or mart_files
    planned = planner(cards_base, full=cards_full, only=cards_only)
    every_card = planner(None, full=True, only=())
    cache: dict[str, list[str]] = {}

    def card_files(marts: list[str]) -> list[str]:
        urls = []
        for mart in marts:
            if mart not in cache:
                cache[mart] = lister(mart)
            urls += cache[mart]
        return sorted(set(urls))

    incremental = {f"loader:{n}": loaders.pairs[f"loader:{n}"] for n in invalidated if f"loader:{n}" in loaders.pairs}
    incremental.update({f"scheda:{s}": card_files(m) for s, m in planned.items()})
    full = dict(loaders.pairs)
    full.update({f"scheda:{s}": card_files(m) for s, m in every_card.items()})
    urls = {u for group in (incremental, full) for files in group.values() for u in files}
    known = sizes(urls, head=head)
    conservative = [c for c in loaders.conservative if c.split(" ")[0] in invalidated]
    return evaluate(incremental, full, known, limit=limit, conservative=conservative)


def write_outputs(result: dict, out: Path | None) -> None:
    if out:
        out.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(summary_markdown(result))
    in_actions = os.environ.get("GITHUB_ACTIONS") == "true"
    for message in result["errors"]:
        print(f"::error::pre-flight P5: {message}" if in_actions else f"✗ pre-flight P5: {message}", file=sys.stderr)
    inc, full = result["incremental"], result["full_dynamic"]
    print(f"pre-flight P5: tetto incrementale {inc['bytes'] / 1e6:.1f} MB ({inc['pairs']} coppie), "
          f"full dinamico {full['bytes'] / 1e6:.1f} MB; consuntivo pendente", file=sys.stderr)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--record", help=argparse.SUPPRESS)
    parser.add_argument("--loaders", default="", help="loader invalidati (virgole)")
    parser.add_argument("--cards-base", type=Path, help="cards.json della base (riuso per fingerprint)")
    parser.add_argument("--cards-full", action="store_true")
    parser.add_argument("--cards-only", default="")
    parser.add_argument("--limit-bytes", type=int, default=int(os.environ.get("EGRESS_LIMIT_BYTES") or DEFAULT_LIMIT))
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    if args.record:
        print(json.dumps(record(args.record)))
        return 0
    all_loaders = sorted(p.name[: -len(".json.py")] for p in LOADERS_DIR.glob("*.json.py"))
    result = preflight(
        [n for n in args.loaders.split(",") if n], all_loaders,
        cards_base=args.cards_base, cards_full=args.cards_full,
        cards_only=[s for s in args.cards_only.split(",") if s], limit=args.limit_bytes,
    )
    write_outputs(result, args.out)
    return 0 if result["ok"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
