#!/usr/bin/env python3
"""Pre-flight del traffico GCS del job dati (U-02, P5).

Prima di eseguire i loader, `snapshot.py build` chiede qui il **tetto** del
traffico della run, senza scaricare dati:

1. **File letti da ogni loader, offline.** Ogni loader gira in un processo
   senza rete a livello di sistema operativo (namespace di rete vuoto, verificato
   prima dell'uso; senza isolamento il pre-flight si ferma) e, dentro
   `offline_registration()`, con una connessione DuckDB finta che registra i
   parquet nominati nelle query e restituisce risultati vuoti: rete Python e
   DuckDB bloccati, connessioni aperte chiuse, registry congelati dal processo
   padre, qualunque modulo sia già importato. Ogni tentativo di accesso remoto
   è un errore bloccante del pre-flight. Se il
   loader si interrompe prima della fine, ai file registrati si aggiungono, per
   prudenza, tutti i file dei dataset e dei mart che nomina (stima
   conservativa, segnalata). I glob registrati si espandono dopo, nella fase
   operativa.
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
    python scripts/egress_preflight.py --record LOADER --frozen FILE   # interno, offline
"""

from __future__ import annotations

import argparse
import ast
import contextlib
import errno
import gc
import io
import json
import os
import re
import runpy
import subprocess
import sys
import tempfile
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


# ── 1. File letti da un loader: registrazione completamente offline ─────────
#
# Incidente del 06/12 (platform-prototype#4): una verifica locale aveva
# importato `_util` prima di sostituire `safe_connect`; nove loader hanno
# interrogato parquet GCS con la connessione vera e altri tre l'hanno aperta su
# URL con glob, rifiutati da DuckDB. La registrazione ora ha due livelli
# indipendenti, e ogni violazione è un errore bloccante del pre-flight (mai una
# «registrazione incompleta» da coprire con la stima conservativa):
#
# 1. **Sistema operativo.** Ogni loader viene registrato in un processo senza
#    rete (namespace di rete vuoto: `unshare`, oppure `sudo -n unshare` sul
#    runner GitHub). L'isolamento viene verificato prima dell'uso; se non è
#    disponibile, il pre-flight si ferma (fail-closed).
# 2. **Processo.** Dentro `offline_registration()`, qualunque cosa sia già
#    importata:
#    - ogni accesso di rete Python fallisce prima di partire (DNS, connect,
#      send su socket già aperti, anche TLS) ed è registrato come violazione,
#      anche se il loader cattura l'eccezione;
#    - DuckDB non può aprire connessioni e quelle già aperte vengono chiuse;
#      una chiusura non riuscita, o una connessione ancora usabile, è una
#      violazione;
#    - `safe_connect`, `object_exists`, `expand_glob` e il fetch dei registry
#      sono sostituiti in ogni modulo che li ha già importati, alias compresi;
#    - registry ACB e registry dei repo arrivano congelati dal processo padre.
# HEAD e listing restano nella fase operativa (`sizes`, `expand`), fuori da qui.


class NetworkBlocked(RuntimeError):
    """Accesso remoto tentato durante la registrazione offline."""


class IsolationViolation(RuntimeError):
    """L'isolamento della registrazione non è garantito."""


class IsolationUnavailable(RuntimeError):
    """Nessun isolamento di rete del sistema operativo disponibile."""


BLOCKED = "pre-flight P5: accesso remoto vietato durante la registrazione offline"
_NETWORK_ERRNOS = {errno.ENETUNREACH, errno.EHOSTUNREACH, errno.ECONNREFUSED, errno.EADDRNOTAVAIL}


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


class _Patches:
    """Sostituzioni con ripristino (servono ai test nello stesso processo)."""

    def __init__(self) -> None:
        self._undo: list[tuple[object, str, object]] = []

    def set(self, target: object, name: str, value: object) -> None:
        self._undo.append((target, name, getattr(target, name)))
        setattr(target, name, value)

    def everywhere(self, original: object, value: object) -> None:
        """Sostituisce `original` in ogni modulo caricato che lo referenzia (alias compresi)."""
        for module in list(sys.modules.values()):
            namespace = getattr(module, "__dict__", None)
            if not isinstance(namespace, dict):
                continue
            for name, current in list(namespace.items()):
                if current is original:
                    self.set(module, name, value)

    def restore(self) -> None:
        for target, name, value in reversed(self._undo):
            setattr(target, name, value)
        self._undo.clear()


def _duckdb_connections(duckdb_module) -> list:
    """Connessioni DuckDB raggiungibili: globali dei moduli, contenitori e chiusure."""
    kind = duckdb_module.DuckDBPyConnection
    found: dict[int, object] = {}
    candidates: list = []
    for module in list(sys.modules.values()):
        candidates.extend(getattr(module, "__dict__", {}).values())
    for obj in gc.get_objects():
        if isinstance(obj, kind):
            candidates.append(obj)
        else:
            candidates.extend(gc.get_referents(obj))
    for obj in candidates:
        if isinstance(obj, kind):
            found[id(obj)] = obj
    return list(found.values())


def _close_connections(connections: Iterable) -> None:
    """Chiude ogni connessione e verifica che non sia più usabile (fail-closed)."""
    for connection in connections:
        try:
            connection.close()
        except Exception as exc:  # noqa: BLE001
            raise IsolationViolation(f"connessione DuckDB preesistente non chiudibile: {exc}") from exc
        try:
            connection.execute("SELECT 1")
        except Exception:  # noqa: BLE001 — atteso: connessione chiusa
            continue
        raise IsolationViolation("connessione DuckDB preesistente ancora usabile dopo la chiusura")


@contextlib.contextmanager
def offline_registration(frozen: dict, seen: set[str], violations: list[str],
                         connections: Callable[[object], list] | None = None):
    """Contesto in cui un loader può girare senza alcun accesso remoto.

    Ogni tentativo bloccato finisce in `violations`, anche se il loader cattura
    l'eccezione. `connections` serve ai test.
    """
    import socket  # noqa: PLC0415
    import ssl  # noqa: PLC0415

    import duckdb  # noqa: PLC0415

    def blocked(*args, **kwargs):
        violations.append(BLOCKED)
        raise NetworkBlocked(BLOCKED)

    patches = _Patches()
    try:
        # Rete Python: risoluzione, connessione e invio su socket già aperti.
        for name in ("getaddrinfo", "create_connection", "gethostbyname", "gethostbyname_ex"):
            patches.everywhere(getattr(socket, name), blocked)
        for cls in (socket.socket, ssl.SSLSocket):
            for name in ("connect", "connect_ex", "send", "sendall", "sendto", "sendfile"):
                if name in vars(cls) or hasattr(cls, name):
                    patches.set(cls, name, blocked)
        # DuckDB: nessuna connessione nuova, nessuna connessione già aperta usabile.
        for name in ("connect", "sql", "query", "execute", "executemany", "read_parquet", "read_csv",
                     "read_json", "from_parquet", "from_csv_auto", "from_query", "default_connection",
                     "table", "view", "values", "arrow", "df", "pl"):
            if callable(getattr(duckdb, name, None)):
                patches.everywhere(getattr(duckdb, name), blocked)
        _close_connections((connections or _duckdb_connections)(duckdb))

        @contextlib.contextmanager
        def recording_connect(*args, **kwargs):
            yield _RecordingConnection(seen)

        import lab_connectors.duckdb as duckdb_connectors  # noqa: PLC0415
        import lab_connectors.gcs as gcs  # noqa: PLC0415
        import lab_connectors.gcs.paths as gcs_paths  # noqa: PLC0415
        from lab_connectors.registry.models import Registry  # noqa: PLC0415

        patches.everywhere(duckdb_connectors.safe_connect, recording_connect)
        # Esistenza e glob si decidono nella fase operativa: qui ogni file
        # dichiarato «esiste» (stima prudente). Un glob di un dataset ACB si
        # espande sulle partizioni dichiarate nel registry congelato; un glob
        # sconosciuto (es. un mart) resta un glob e lo espande il processo
        # padre, con un listing autorizzato.
        declared: dict[str, list[str]] = {}
        for group in ((frozen.get("acb") or {}).get("datasets") or {}).values():
            for entry in group if isinstance(group, list) else [group]:
                path = ((entry or {}).get("location") or {}).get("path") or ""
                years = sorted(str(y) for y in (entry.get("partitions") or {}) if str(y).isdigit())
                if "*" in path and years:
                    declared[path] = [path.replace("*", year) for year in years]

        def offline_glob(path, *args, **kwargs):
            return list(declared.get(path, [path]))

        patches.everywhere(gcs.object_exists, lambda *a, **k: True)
        patches.everywhere(gcs_paths.expand_glob, offline_glob)

        # Registry congelati dal processo padre, anche se già caricati.
        if str(LOADERS_DIR) not in sys.path:
            sys.path.insert(0, str(LOADERS_DIR))
        import _registry  # noqa: PLC0415
        import _util  # noqa: PLC0415
        import _views  # noqa: PLC0415

        acb_url = _registry.ACB_TOPIC_INDEX_URL

        def frozen_fetch(url: str) -> dict:
            if url == acb_url and frozen.get("acb") is not None:
                return frozen["acb"]
            message = f"{BLOCKED}: {url} non congelato"
            violations.append(message)
            raise NetworkBlocked(message)

        def frozen_repo_registry(repo: str):
            payload = (frozen.get("repos") or {}).get(repo)
            if payload is None:
                message = f"{BLOCKED}: registry del repo {repo!r} non congelato"
                violations.append(message)
                raise NetworkBlocked(message)
            return Registry.from_dict(payload)

        patches.everywhere(_registry.fetch_json, frozen_fetch)
        patches.everywhere(_views._repo_registry, frozen_repo_registry)  # noqa: SLF001
        patches.set(_registry, "_REGISTRY_CACHE", None)
        _util._LOCATION_CACHE.clear()  # noqa: SLF001
        _views._dataset_meta.cache_clear()  # noqa: SLF001
        if hasattr(_views, "mart_location"):
            _views.mart_location.cache_clear()
        yield
    finally:
        patches.restore()


def _network_failure(exc: BaseException) -> str | None:
    """Un tentativo di rete in una catena di eccezioni (anche se il loader l'ha avvolta)."""
    seen = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        if isinstance(exc, (NetworkBlocked, IsolationViolation)):
            return str(exc)
        if isinstance(exc, OSError) and (exc.errno in _NETWORK_ERRNOS or type(exc).__name__ == "gaierror"):
            return f"tentativo di rete fallito per l'isolamento: {exc}"
        name, text = type(exc).__name__, str(exc)
        if name in ("IOException", "HTTPException") or "Could not establish connection" in text:
            return f"DuckDB ha tentato un accesso remoto: {name}: {text[:200]}"
        if name == "ConnectionException" and "closed" in text.lower():
            return f"uso di una connessione DuckDB preesistente (chiusa dalla guardia): {text[:200]}"
        exc = exc.__cause__ or exc.__context__
    return None


def record(name: str, frozen: dict, loader_path: Path | None = None,
           connections: Callable[[object], list] | None = None) -> dict:
    """File nominati dal loader nelle query, senza alcun accesso remoto.

    `violation` vero = l'isolamento non ha tenuto o il loader ha tentato un
    accesso remoto: errore bloccante del pre-flight, mai stima conservativa.
    `loader_path` e `connections` servono ai test.
    """
    seen: set[str] = set()
    violations: list[str] = []
    error = None
    cwd = os.getcwd()
    try:
        os.chdir(ROOT)
        with offline_registration(frozen, seen, violations, connections), contextlib.redirect_stdout(io.StringIO()):
            try:
                runpy.run_path(str(loader_path or LOADERS_DIR / f"{name}.json.py"), run_name="__main__")
            except SystemExit as exc:
                if exc.code not in (0, None):
                    error = f"exit {exc.code}"
            except Exception as exc:  # noqa: BLE001 — risultati vuoti: il loader può fermarsi prima della fine
                error = f"{type(exc).__name__}: {exc}"
                network = _network_failure(exc)
                if network:
                    violations.append(network)
    except IsolationViolation as exc:
        violations.append(str(exc))
        error = f"IsolationViolation: {exc}"
    finally:
        os.chdir(cwd)
    if violations:
        return {"urls": sorted(seen), "complete": False, "violation": True,
                "error": error or violations[0], "violations": violations}
    return {"urls": sorted(seen), "complete": error is None, "violation": False, "error": error}


# ── Isolamento di rete del sistema operativo ────────────────────────────────

_PROBE = (
    "import socket\n"
    "names = [l.split(':')[0].strip() for l in open('/proc/net/dev').read().splitlines()[2:]]\n"
    "up = [n for n in names if n and n != 'lo']\n"
    "try:\n"
    "    socket.getaddrinfo('storage.googleapis.com', 443)\n"
    "    dns = True\n"
    "except OSError:\n"
    "    dns = False\n"
    "print('ISOLATO' if not up and not dns else f'NON ISOLATO interfacce={up} dns={dns}')\n"
)


def isolation_candidates() -> list[list[str]]:
    """Prefissi che tolgono la rete al sottoprocesso.

    - `unshare --net --map-root-user`: senza privilegi, dove i namespace utente
      sono permessi (Linux locale, WSL);
    - `sudo -n unshare --net` e poi `setpriv` per tornare all'utente del job:
      runner GitHub Ubuntu, dove AppArmor limita i namespace senza privilegi e
      `sudo` non chiede password.

    **Rischio operativo accettato** (accordo con Gabri, platform-prototype#4):
    il pre-flight dipende da `unshare` o da `sudo -n unshare` sul runner. Se
    un'immagine del runner cambia comportamento, il pre-flight si ferma
    (fail-closed) e con lui ogni run del job dati. La sentinella è il test
    `test_sul_runner_github_l_isolamento_di_rete_e_disponibile`, che gira solo
    su GitHub Actions e segnala il problema prima del job dati.
    """
    uid, gid = os.getuid(), os.getgid()  # type: ignore[attr-defined]
    return [
        ["unshare", "--net", "--map-root-user", "--"],
        ["sudo", "-n", "--preserve-env", "unshare", "--net", "--",
         "setpriv", f"--reuid={uid}", f"--regid={gid}", "--init-groups", "--"],
    ]


def isolation_prefix(candidates: list[list[str]] | None = None,
                     probe: Callable[[list[str]], str] | None = None) -> list[str]:
    """Il primo prefisso che isola davvero; altrimenti `IsolationUnavailable`."""
    if os.name != "posix" or not Path("/proc/net/dev").exists():
        raise IsolationUnavailable("isolamento di rete disponibile solo su Linux: pre-flight non eseguibile qui")

    def default_probe(prefix: list[str]) -> str:
        try:
            out = subprocess.run(prefix + [sys.executable, "-I", "-c", _PROBE],
                                 capture_output=True, timeout=30, check=False)
        except (OSError, subprocess.TimeoutExpired) as exc:
            return f"errore: {exc}"
        return out.stdout.decode("utf-8", "replace").strip() or out.stderr.decode("utf-8", "replace").strip()[-200:]

    attempts = []
    for prefix in candidates if candidates is not None else isolation_candidates():
        outcome = (probe or default_probe)(prefix)
        if outcome == "ISOLATO":
            return prefix
        attempts.append(f"{' '.join(prefix[:3])}…: {outcome}")
    raise IsolationUnavailable("nessun isolamento di rete verificato (" + "; ".join(attempts) + ")")


def freeze_inputs(datasets: list[dict]) -> dict:
    """Fase operativa: registry ACB e registry dei repo, una volta per run."""
    sys.path.insert(0, str(LOADERS_DIR))
    import _registry  # noqa: PLC0415
    import _views  # noqa: PLC0415
    from lab_connectors.registry.client import registry_to_dict  # noqa: PLC0415

    repos = {}
    for repo in sorted({d.get("registry_source") for d in datasets} - {None, ""}):
        try:
            repos[repo] = registry_to_dict(_views._repo_registry(repo))  # noqa: SLF001
        except Exception as exc:  # noqa: BLE001 — il loader che ne ha bisogno risulterà in violazione
            print(f"! registry del repo {repo} non disponibile: {exc}", file=sys.stderr)
    return {"acb": _registry.fetch_json(_registry.ACB_TOPIC_INDEX_URL), "repos": repos}


def record_loaders(names: Iterable[str], frozen: dict, workers: int = 8,
                   runner: Callable[[str], dict] | None = None,
                   prefix: list[str] | None = None,
                   loader_paths: dict[str, Path] | None = None) -> dict[str, dict]:
    """File letti da ciascun loader: un processo isolato per loader, input congelati.

    Senza isolamento verificato solleva `IsolationUnavailable` (fail-closed).
    """
    names = sorted(set(names))
    if runner:
        return {name: runner(name) for name in names}
    prefix = isolation_prefix() if prefix is None else prefix
    with tempfile.TemporaryDirectory() as tmp:
        frozen_file = Path(tmp) / "frozen.json"
        frozen_file.write_text(json.dumps(frozen), encoding="utf-8")

        def run(name: str) -> dict:
            command = prefix + [sys.executable, str(Path(__file__).resolve()), "--record", name,
                                "--frozen", str(frozen_file)]
            if loader_paths and name in loader_paths:
                command += ["--loader-path", str(loader_paths[name])]
            try:
                result = subprocess.run(command, capture_output=True, cwd=ROOT, timeout=RECORD_TIMEOUT_S, check=False)
            except subprocess.TimeoutExpired:
                return {"urls": [], "complete": False, "violation": False, "error": f"oltre {RECORD_TIMEOUT_S}s"}
            try:
                return json.loads(result.stdout.decode("utf-8").strip().splitlines()[-1])
            except (IndexError, ValueError):
                stderr = result.stderr.decode("utf-8", "replace")[-300:]
                # Uscita illeggibile: non si sa cosa abbia fatto il processo. Fail-closed.
                return {"urls": [], "complete": False, "violation": True,
                        "error": f"registrazione senza esito leggibile: {stderr}"}

        with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
            return dict(zip(names, pool.map(run, names)))


def expand(urls: Iterable[str], lister: Callable[[str], list[str]] | None = None) -> dict[str, list[str]]:
    """Fase operativa: un glob registrato diventa l'elenco dei file reali."""
    def default(url: str) -> list[str]:
        from lab_connectors.gcs.paths import expand_glob  # noqa: PLC0415

        return [to_https(u) for u in expand_glob("gs://" + url[len(GCS):])]

    out = {}
    for url in sorted(set(urls)):
        out[url] = (lister or default)(url) if "*" in url else [url]
    return out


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


# Funzioni che scelgono i file letti da un loader: il primo argomento è lo slug
# di un dataset del registry o il nome di un mart.
_DATA_HELPERS = {
    "get_location", "single_file_ref", "_parquet_refs", "_parquet_exists", "load_dataset", "raw_sample",
    "dataset_years", "latest_year", "latest_partition", "available_partitions", "mart_rows", "mart_urls",
}
# Costruzioni di percorsi fuori dal registry: con queste la stima non è dimostrabile.
_FORBIDDEN_CALLS = {"https_url", "resolve", "location_urls", "expand_glob", "object_exists", "list_objects"}


def static_coverage(text: str, datasets: list[dict]) -> tuple[bool, str, list[str]]:
    """La stima conservativa copre tutto ciò che il loader può leggere?

    Dimostrabile se, nel sorgente del loader:
      - ogni chiamata a una funzione che sceglie i file ha come primo argomento
        uno slug letterale (direttamente o tramite una costante del modulo)
        che è un dataset del registry o un suo mart;
      - non ci sono URL o percorsi GCS scritti a mano, né costruzioni di
        percorsi fuori dal registry (`https_url`, `resolve`, …).
    Allora i file letti sono un sottoinsieme di quelli della stima: tutte le
    partizioni dichiarate dei dataset citati e tutti i file dei loro mart.
    Se non è dimostrabile, il pre-flight si ferma (fail-closed).
    """
    if not text.strip():
        return False, "sorgente del loader non disponibile", []
    try:
        tree = ast.parse(text)
    except SyntaxError as exc:
        return False, f"sorgente non analizzabile: {exc}", []
    constants: dict[str, str] = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    constants[target.id] = node.value.value
    known = {s for d in datasets for s in (d.get("slug"), d.get("url_slug")) if s}
    known |= {m for d in datasets for m in (d.get("mart_refs") or [])}
    used: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Constant) and isinstance(node.value, str) and (
                "storage.googleapis.com" in node.value or "gs://" in node.value):
            return False, f"percorso GCS scritto nel loader: {node.value[:60]}", []
        if not isinstance(node, ast.Call):
            continue
        name = node.func.id if isinstance(node.func, ast.Name) else getattr(node.func, "attr", None)
        if name in _FORBIDDEN_CALLS:
            return False, f"percorso costruito fuori dal registry ({name})", []
        if name not in _DATA_HELPERS:
            continue
        arg = node.args[0] if node.args else next((k.value for k in node.keywords if k.arg in ("slug", "ref")), None)
        if isinstance(arg, ast.Constant) and isinstance(arg.value, str):
            slug = arg.value
        elif isinstance(arg, ast.Name) and arg.id in constants:
            slug = constants[arg.id]
        else:
            return False, f"{name}: slug non letterale alla riga {node.lineno}", []
        if slug not in known:
            return False, f"{name}: {slug!r} non è un dataset o un mart del registry", []
        used.add(slug)
    if not used:
        return False, "nessuno slug del registry riconosciuto nel loader", []
    return True, "copertura dimostrata", sorted(used)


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

_CLIENT = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,80}$")


def client_name() -> str | None:
    """`DCL_CLIENT_NAME` valido, oppure None. Nessun ripiego su `dcl-unknown/0`:
    ogni accesso a GCS del pre-flight deve essere attribuibile nei log."""
    value = (os.environ.get("DCL_CLIENT_NAME") or "").strip()
    if not _CLIENT.match(value) or value.startswith("dcl-unknown"):
        return None
    return value



def head_size(url: str) -> int | None:
    """`Content-Length` dell'oggetto; 0 se non esiste; None se non verificabile."""
    client = client_name()
    if client is None:
        return None  # non attribuibile: dimensione non verificabile, quindi fail-closed
    agent = f"{client} egress-preflight"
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
    uncovered: list[str] = field(default_factory=list)


def loader_pairs(recorded: dict[str, dict], datasets: list[dict], texts: dict[str, str],
                 mart_lister: Callable[[str], list[str]] | None = None) -> Estimate:
    estimate = Estimate()
    lister = mart_lister or mart_files
    for name, result in sorted(recorded.items()):
        urls = set(result.get("urls") or [])
        if result.get("violation"):
            continue  # errore bloccante del pre-flight, mai stima conservativa
        if not result.get("complete"):
            provable, why, _ = static_coverage(texts.get(name, ""), datasets)
            if not provable:
                # Fail-closed: senza copertura dimostrata il tetto non è affidabile.
                estimate.uncovered.append(f"{name}: {why}")
                continue
            found, marts = mentioned(texts.get(name, ""), datasets)
            for entry in found:
                urls.update(dataset_files(entry))
            for mart in marts:
                try:
                    urls.update(lister(mart))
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
             *, limit: int, conservative: list[str], fatal: list[str] | None = None) -> dict:
    """Esito del pre-flight. `ok` falso = la run non deve scaricare dati."""
    inc_bytes, inc_missing, inc_unknown = total(incremental, known)
    full_bytes, _, full_unknown = total(full, known)
    by_consumer = sorted(((sum(known.get(u) or 0 for u in urls), name, len(urls))
                          for name, urls in incremental.items()), reverse=True)
    errors = [f"isolamento della registrazione violato: {message}" for message in fatal or []]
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
              glob_lister: Callable[[str], list[str]] | None = None,
              datasets: list[dict] | None = None) -> dict:
    """Tetto incrementale e full dinamico per coppia; guardia sulla soglia."""
    client = client_name()
    if client is None:
        return evaluate({}, {}, {}, limit=limit, conservative=[], fatal=[
            "DCL_CLIENT_NAME assente o non valido: il pre-flight fa HEAD su GCS e deve essere attribuibile (niente dcl-unknown/0)"])
    invalidated = sorted(set(invalidated))
    all_loaders = sorted(set(all_loaders))
    if datasets is None:
        sys.path.insert(0, str(LOADERS_DIR))
        from _registry import build_catalog, load_registry  # noqa: PLC0415

        datasets = build_catalog(load_registry())["datasets"]
    texts = {n: (LOADERS_DIR / f"{n}.json.py").read_text(encoding="utf-8")
             for n in all_loaders if (LOADERS_DIR / f"{n}.json.py").exists()}
    # Registrazione offline (input congelati), poi fase operativa: glob e HEAD.
    try:
        recorded = recorder(all_loaders) if recorder else record_loaders(all_loaders, freeze_inputs(datasets))
    except IsolationUnavailable as exc:
        return evaluate({}, {}, {}, limit=limit, conservative=[], fatal=[str(exc)])
    fatal = [f"{name}: {result.get('error')}" for name, result in sorted(recorded.items()) if result.get("violation")]
    if fatal:
        # Nessun tetto su una registrazione non affidabile: la run si ferma.
        return evaluate({}, {}, {}, limit=limit, conservative=[], fatal=fatal)
    globs = expand({u for r in recorded.values() for u in r.get("urls") or [] if "*" in u}, lister=glob_lister)
    for result in recorded.values():
        result["urls"] = sorted({f for u in result.get("urls") or [] for f in globs.get(u, [u])})
    loaders = loader_pairs(recorded, datasets, texts, mart_lister=mart_lister)
    blocking = [u for u in loaders.uncovered if u.split(":", 1)[0] in invalidated]
    if blocking:
        return evaluate({}, {}, {}, limit=limit, conservative=[], fatal=[
            f"copertura della stima conservativa non dimostrata per {u}" for u in blocking])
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
    parser.add_argument("--frozen", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--loader-path", type=Path, help=argparse.SUPPRESS)
    parser.add_argument("--loaders", default="", help="loader invalidati (virgole)")
    parser.add_argument("--cards-base", type=Path, help="cards.json della base (riuso per fingerprint)")
    parser.add_argument("--cards-full", action="store_true")
    parser.add_argument("--cards-only", default="")
    parser.add_argument("--limit-bytes", type=int, default=int(os.environ.get("EGRESS_LIMIT_BYTES") or DEFAULT_LIMIT))
    parser.add_argument("--out", type=Path)
    args = parser.parse_args(argv)
    if args.record:
        frozen = json.loads(args.frozen.read_text(encoding="utf-8")) if args.frozen else {}
        print(json.dumps(record(args.record, frozen, loader_path=args.loader_path)))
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
