#!/usr/bin/env python3
"""Snapshot dei dati dell'Explorer (U-02): produzione e validazione.

Il sito non deve eseguire loader né dipendere da `src/.observablehq/cache`
(R-01). Questo script è il **job dati**: produce in una cartella uno snapshot
completo e verificabile, che il job sito installa come file statici
(`scripts/snapshot-site.mjs`). Specifica: `U02_SNAPSHOTS_SPEC.md` (lab-ops,
`proposals/platform-redesign/docs/SNAPSHOTS.md`).

Contenuto di uno snapshot:

    index.json                 indice: provenienza, freschezza, sha256 per file
    data/<loader>.json         un file per ogni src/data/<loader>.json.py
    cards/cards.json           schede dataset (build_cards.py)
    projects/projects.json     progetti (build_projects.py)
    projects/pages/<slug>.md   pagine generate dei progetti

L'elenco atteso è **derivato** dai loader e da `projects.json`, mai scritto a
mano: un loader aggiunto senza output nello snapshot rende rosso il job.

Uso:
    python scripts/snapshot.py build --out DIR [--base DIR --base-sha SHA]
                                     [--full] [--datasets a,b] [--workers 4]
                                     [--egress-limit-bytes N]
    python scripts/snapshot.py validate DIR [--max-age-hours 26] [--stale warn]
    python scripts/snapshot.py expected [--projects FILE]

Il comando `build` riusa `invalidate_cache.py` e `prefetch.py` (motore
incrementale, #308) e i generatori `build_cards.py` e `build_projects.py`.
Prima dei loader gira il pre-flight del traffico GCS (`egress_preflight.py`,
P5): oltre la soglia provvisoria la run si ferma senza scaricare dati.

Bootstrap: senza snapshot di base il refresh è completo e va chiesto in modo
esplicito con `--full` (avvio manuale di `data.yml` con `full_refresh`). Le
esecuzioni pianificate e su evento senza base falliscono invece di ripartire
da zero (SNAPSHOTS.md §4.3: egress di un run completo ≈ 9,1 GB).

Cambio d'anno (M3 di #330): i loader che usano l'ultimo anno completo
(`until="last_complete"`, `last_complete_year()`) dipendono dalla data, non
solo da sorgenti e `last_run`. Ogni loro file nell'indice registra
`last_complete_year`; quando cambia (es. 2026 → 2027) si rigenerano solo quei
loader, anche se sorgenti e registry sono invariati.

Freschezza (decisione di Matteo del 05/12, review di #328): ogni run riuscita
pubblica l'indice, anche se i dati non cambiano. `generated_at` (con
`snapshot_id` e `producer`) resta quello della run che ha prodotto i dati;
`last_run` e `validation.validated_at` dicono quando il job dati è riuscito
l'ultima volta. Una run fallita non pubblica nulla, quindi non li fa avanzare.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOADERS_DIR = ROOT / "src" / "data"
PAGES_DIR = ROOT / "src" / "progetti"
SCHEMA_VERSION = 1
INDEX = "index.json"
ACB_TOPIC_INDEX_URL = (
    "https://raw.githubusercontent.com/dataciviclab/agent-context-builder/context/topic_index.json"
)
# Loader di soli metadati: letti via HTTP, nessun GCS, rigenerati a ogni run.
METADATA_LOADERS = ("catalog", "themes", "osservatorio")
# Pagine sorgente di src/progetti/: non sono artefatti e non vanno nello snapshot.
SOURCE_PAGES = {"index.md", "ecosistema.md"}

_SHA = re.compile(r"^[0-9a-f]{40}$")
_SHA256 = re.compile(r"^[0-9a-f]{64}$")
_UTC = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")
_PATH = re.compile(
    r"^(data/[a-z0-9-]+\.json|cards/cards\.json|projects/projects\.json"
    r"|projects/pages/[a-z0-9-]+\.md|platform\.json|radar/radar_summary\.json)$"
)
KINDS = {"loader", "cards", "projects", "project_page", "manifest", "radar"}
REQUIRED = (
    "schema_version", "snapshot_id", "generated_at", "producer", "source_commit",
    "parent_snapshot", "inputs", "files", "validation",
)


# ── Elenco atteso ───────────────────────────────────────────────────────────

def loader_names(loaders_dir: Path | None = None) -> list[str]:
    """`src/data/<nome>.json.py` → `<nome>`."""
    return sorted(p.name[: -len(".json.py")] for p in (loaders_dir or LOADERS_DIR).glob("*.json.py"))


def project_slugs(projects_doc: dict) -> list[str]:
    """Slug delle pagine generate, dallo stesso `projects.json` dello snapshot."""
    projects = projects_doc.get("projects")
    if not isinstance(projects, list):
        raise ValueError("projects.json: manca l'elenco 'projects'")
    slugs = [p.get("slug", "") for p in projects]
    bad = [s for s in slugs if not re.fullmatch(r"[a-z0-9-]+", s or "")]
    if bad:
        raise ValueError(f"projects.json: slug non validi {bad[:3]}")
    return sorted(set(slugs) - {Path(n).stem for n in SOURCE_PAGES})


def expected_files(loaders: list[str], projects_doc: dict) -> dict[str, str]:
    """path nello snapshot → kind. Derivato, mai scritto a mano."""
    expected = {f"data/{name}.json": "loader" for name in loaders}
    expected["cards/cards.json"] = "cards"
    expected["projects/projects.json"] = "projects"
    for slug in project_slugs(projects_doc):
        expected[f"projects/pages/{slug}.md"] = "project_page"
    return dict(sorted(expected.items()))


# ── Utilità ─────────────────────────────────────────────────────────────────

# ── Cambio d'anno (M3 di #330) ──────────────────────────────────────────────

_YEAR_DEPENDENT = re.compile(r"\blast_complete(?:_year)?\b")


def year_dependent(text: str) -> bool:
    """Il loader usa l'ultimo anno completo (`until="last_complete"` o `last_complete_year()`)."""
    return bool(_YEAR_DEPENDENT.search(text))


def last_complete_year(today: date) -> int:
    """La regola di `src/data/_views.py`: una sola definizione, nessuna copia."""
    sys.path.insert(0, str(LOADERS_DIR))
    from _views import last_complete_year as rule  # noqa: PLC0415

    return rule(today)


def recorded_year(entry: dict | None) -> int | None:
    """Ultimo anno completo con cui è stato calcolato un file della base.

    Gli snapshot precedenti a M3 non lo registrano: si ricava da `produced_at`.
    A inizio anno non si può: con la vecchia regola l'anno appena finito era già
    completo dal 1° gennaio, con quella attuale no. In quel caso l'anno è
    sconosciuto (None) e il file si rigenera.
    """
    if not entry:
        return None
    value = entry.get("last_complete_year")
    if isinstance(value, int) and not isinstance(value, bool):
        return value
    moment = parse_time(entry.get("produced_at"))
    if moment is None:
        return None
    before = moment.year - 1  # vecchia regola: solo l'anno in corso è parziale
    return before if last_complete_year(moment.date()) == before else None


def year_invalidations(texts: dict[str, str], base_files: dict[str, dict], current_year: int) -> list[str]:
    """Loader da rigenerare perché è cambiato l'ultimo anno completo.

    Solo i loader dipendenti dalla data e con un file nella base calcolato con
    un altro anno: gli altri non si toccano (nessuna rigenerazione a tappeto).
    """
    names = []
    for name, text in sorted(texts.items()):
        if not year_dependent(text):
            continue
        entry = base_files.get(f"data/{name}.json")
        if entry is not None and recorded_year(entry) != current_year:
            names.append(name)
    return names


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(microsecond=0)


def iso(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_time(value: str | None) -> datetime | None:
    """Data ISO; senza fuso orario si legge come UTC (es. `generated_at` di ACB)."""
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def read_index(directory: Path) -> dict | None:
    path = directory / INDEX
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def json_rows(path: Path) -> int | None:
    data = json.loads(path.read_text(encoding="utf-8"))
    return len(data) if isinstance(data, list) else None


def is_empty_json(path: Path) -> bool:
    data = json.loads(path.read_text(encoding="utf-8"))
    return data in ([], {}, None, "")


# ── Freschezza e provenienza delle fonti ────────────────────────────────────

def dataset_last_runs(registry: dict) -> dict[str, str]:
    """slug DI → `last_run.at` (topic_index di ACB)."""
    runs: dict[str, str] = {}
    for dataset in registry.get("datasets", []):
        last = dataset.get("last_run") or {}
        if dataset.get("slug") and last.get("at"):
            runs[dataset["slug"]] = str(last["at"])
    return dict(sorted(runs.items()))


def changed_datasets(previous: dict[str, str], current: dict[str, str]) -> list[str]:
    """Dataset con `last_run` nuovo o cambiato: recupera i `data_updated` persi."""
    return sorted(slug for slug, at in current.items() if previous.get(slug) != at)


def base_last_runs(base: dict | None) -> dict[str, str]:
    """`dataset_last_runs` registrati nello snapshot di base (vuoto se assenti)."""
    for source in (base or {}).get("inputs", []):
        if source.get("id") == "acb_topic_index":
            return source.get("dataset_last_runs") or {}
    return {}


def datasets_to_refresh(
    base: dict | None, requested: list[str], current_runs: dict[str, str]
) -> tuple[list[str], str]:
    """Dataset da rinfrescare: quelli richiesti più i `last_run` cambiati dalla base.

    Se la base non registra i `last_run` (bootstrap, snapshot di prova), il
    confronto segnerebbe tutto come cambiato: un refresh completo non chiesto,
    con egress GCS. In quel caso il recupero si salta con un avviso.
    """
    datasets = sorted(set(requested))
    if not base:
        return datasets, ""
    previous = base_last_runs(base)
    if not previous:
        return datasets, "! base senza dataset_last_runs: recupero dei data_updated saltato"
    recovered = changed_datasets(previous, current_runs)
    if not recovered:
        return datasets, ""
    return sorted(set(datasets) | set(recovered)), (
        f"last_run cambiato dopo lo snapshot precedente: {len(recovered)} dataset"
    )


def loader_sources(texts: dict[str, str], last_runs: dict[str, str]) -> dict[str, str]:
    """loader → `last_run` più recente tra i dataset che legge (se noti).

    La stringa resta quella del registry, con la sua precisione originale
    (anche i microsecondi): l'equivalenza in ombra la confronta con il
    `last_run.at` del registry del deploy, e riformattarla ai secondi
    produrrebbe falsi «sorgenti aggiornate» (decisione di Gabri,
    platform-prototype#4, commento 7465686231).
    """
    from scripts.invalidate_cache import _mentions  # noqa: PLC0415 — stessa regola dell'invalidazione

    result: dict[str, str] = {}
    for name, text in texts.items():
        moments = [
            (parse_time(at), at)
            for slug, at in last_runs.items()
            if _mentions(text, slug) and parse_time(at)
        ]
        if moments:
            result[name] = max(moments, key=lambda moment: moment[0])[1]
    return result


def registry_acquired_at(cache_file: Path | None, now: datetime) -> datetime:
    """Quando il registry è stato davvero scaricato.

    `_registry.fetch_json` scrive la cache al download e la riusa per un'ora
    senza riscriverla: la data di modifica della cache è l'acquisizione
    effettiva, anche quando il registry arriva dalla cache. Senza cache (non
    scritta) l'acquisizione è adesso.
    """
    if cache_file and cache_file.exists():
        return datetime.fromtimestamp(cache_file.stat().st_mtime, timezone.utc)
    return now


def acb_input(
    registry: dict, now: datetime, cache_file: Path | None, max_age_hours: float,
    fetched_at: datetime | None = None,
) -> dict:
    """Ingresso ACB nell'indice: data dichiarata dalla fonte, hash, freschezza.

    `fetched_at` è l'acquisizione effettiva del registry (`registry_acquired_at`),
    non l'ora della run: un registry riusato dalla cache non riceve una data nuova.
    """
    declared = registry.get("updated_at") or None
    moment = parse_time(declared)
    freshness = "unknown"
    if moment:
        freshness = "fresh" if now - moment <= timedelta(hours=max_age_hours) else "stale"
    digest = sha256_file(cache_file) if cache_file and cache_file.exists() else "0" * 64
    entry = {
        "id": "acb_topic_index",
        "url": ACB_TOPIC_INDEX_URL,
        "source_updated_at": declared,
        "fetched_at": iso(fetched_at or registry_acquired_at(cache_file, now)),
        "sha256": digest,
        "freshness": freshness,
        "dataset_last_runs": dataset_last_runs(registry),
    }
    if declared and moment and not re.search(r"(Z|[+-]\d{2}:?\d{2})$", str(declared)):
        entry["source_updated_at_note"] = "senza fuso orario nella fonte: letto come UTC"
    return entry


# ── Indice ──────────────────────────────────────────────────────────────────

def data_unchanged(files: list[dict], base: dict | None) -> bool:
    """Stessi file con lo stesso contenuto della base (i metadati non contano)."""
    if not base:
        return False
    previous = {entry.get("path"): entry.get("sha256") for entry in base.get("files", [])}
    return previous == {entry["path"]: entry["sha256"] for entry in files}


def apply_run(index: dict, base: dict | None, now: datetime, run: dict) -> dict:
    """Metadati della run riuscita, separati dalla data dei dati.

    Se il contenuto dei dati è identico alla base, `snapshot_id`,
    `generated_at` e `producer` restano quelli della base: è cambiato solo
    quando il job dati è stato eseguito e validato (`last_run`,
    `validation.validated_at`), non il dato.
    """
    changed = not data_unchanged(index["files"], base)
    if not changed:
        for key in ("snapshot_id", "generated_at", "producer"):
            index[key] = base[key]
    index["last_run"] = {
        "at": iso(now),
        "run_id": run["run_id"],
        "run_attempt": run["run_attempt"],
        "trigger": run["trigger"],
        "data_changed": changed,
    }
    return index


def mark_validated(index: dict, moment: datetime) -> dict:
    """`validation.validated_at` e `last_run.at`: il momento in cui la validazione
    si è conclusa con successo (non l'inizio della run)."""
    index["validation"]["validated_at"] = iso(moment)
    if index.get("last_run"):
        index["last_run"]["at"] = iso(moment)
    return index


def describe(
    out: Path,
    rel: str,
    kind: str,
    producer: str,
    now: datetime,
    base_entry: dict | None,
    base_sha: str | None,
    source_updated_at: str | None = None,
    year: int | None = None,
) -> dict:
    """Voce dell'indice. Se il contenuto è identico alla base, conserva l'origine.

    `year`: ultimo anno completo usato dal loader, solo per i loader che
    dipendono dalla data (M3). Aggiornato anche se il contenuto è identico,
    perché il loader è stato rieseguito con il nuovo anno.
    """
    path = out / rel
    digest = sha256_file(path)
    reused = bool(base_entry and base_entry.get("sha256") == digest)
    return {
        "path": rel,
        "kind": kind,
        "sha256": digest,
        "bytes": path.stat().st_size,
        "rows": json_rows(path) if rel.endswith(".json") else None,
        "producer": producer,
        "produced_at": base_entry["produced_at"] if reused else iso(now),
        "reused_from": (base_entry.get("reused_from") or base_sha) if reused else None,
        "source_updated_at": source_updated_at,
        **({"last_complete_year": year} if year is not None else {}),
    }


# ── Validazione ─────────────────────────────────────────────────────────────

def validate(
    directory: Path,
    *,
    loaders: list[str] | None = None,
    now: datetime | None = None,
    max_age_hours: float = 26,
    stale: str = "error",
) -> tuple[list[str], list[str]]:
    """Ritorna (errori, avvisi). Nessun errore = snapshot pubblicabile/installabile."""
    errors: list[str] = []
    warnings: list[str] = []
    now = now or utc_now()
    try:
        index = read_index(directory)
    except ValueError as exc:
        return [f"{INDEX} non valido: {exc}"], warnings
    if index is None:
        return [f"{INDEX} assente in {directory}"], warnings

    # Schema canonico (copia versionata di lab-ops): struttura, tipi, valori
    # ammessi, proprietà non ammesse, percorsi duplicati. Prima di ogni mappa.
    from scripts.index_schema import validate_index  # noqa: PLC0415

    errors = validate_index(index)
    if errors:
        return errors, warnings

    # Schema e provenienza (controlli semantici oltre lo schema)
    for key in REQUIRED:
        if key not in index:
            errors.append(f"indice: manca '{key}'")
    if errors:
        return errors, warnings
    if index["schema_version"] != SCHEMA_VERSION:
        errors.append(f"indice: schema_version {index['schema_version']} != {SCHEMA_VERSION}")
    if not _UTC.match(str(index["generated_at"])):
        errors.append("indice: generated_at non è UTC ISO (…Z)")
    if not _SHA.match(str(index["source_commit"])):
        errors.append("provenienza: source_commit non è uno SHA di 40 caratteri")
    parent = index["parent_snapshot"]
    if parent is not None and not _SHA.match(str(parent)):
        errors.append("provenienza: parent_snapshot non è uno SHA")
    producer = index["producer"] if isinstance(index["producer"], dict) else {}
    for key in ("repository", "workflow", "run_id", "trigger"):
        if not producer.get(key):
            errors.append(f"provenienza: producer.{key} mancante")
    if (index.get("validation") or {}).get("status") != "passed":
        errors.append("indice: validation.status diverso da 'passed'")
    validated_at = (index.get("validation") or {}).get("validated_at")
    if validated_at is not None and not _UTC.match(str(validated_at)):
        errors.append("indice: validation.validated_at non è UTC ISO (…Z)")
    last_run = index.get("last_run")
    if last_run is not None:
        if not isinstance(last_run, dict) or not _UTC.match(str(last_run.get("at", ""))):
            errors.append("indice: last_run.at non è UTC ISO (…Z)")
        elif not isinstance(last_run.get("data_changed"), bool):
            errors.append("indice: last_run.data_changed non è booleano")
        elif str(index["generated_at"]) > str(last_run["at"]):
            errors.append("indice: generated_at successivo a last_run.at")

    # Completezza rispetto all'elenco derivato
    listed = {entry.get("path"): entry for entry in index["files"] if isinstance(entry, dict)}
    projects_file = directory / "projects" / "projects.json"
    try:
        projects_doc = json.loads(projects_file.read_text(encoding="utf-8"))
        expected = expected_files(loaders if loaders is not None else loader_names(), projects_doc)
    except (OSError, ValueError) as exc:
        errors.append(f"completezza: projects.json illeggibile ({exc})")
        expected = {}
    if expected:
        for rel in sorted(set(expected) - set(listed)):
            errors.append(f"completezza: manca {rel}")
        for rel in sorted(set(listed) - set(expected)):
            errors.append(f"completezza: file non atteso {rel}")
    on_disk = {
        p.relative_to(directory).as_posix()
        for p in directory.rglob("*")
        if p.is_file() and ".git" not in p.relative_to(directory).parts
    } - {INDEX}
    for rel in sorted(on_disk - set(listed)):
        errors.append(f"completezza: file su disco non indicizzato {rel}")

    # Checksum, forma e contenuto
    for rel, entry in sorted(listed.items()):
        if not rel or not _PATH.match(rel):
            errors.append(f"schema: path non ammesso {rel!r}")
            continue
        kind = entry.get("kind")
        if kind not in KINDS or (rel in expected and expected[rel] != kind):
            errors.append(f"schema: kind non valido per {rel}")
        if not _SHA256.match(str(entry.get("sha256", ""))):
            errors.append(f"schema: sha256 non valido per {rel}")
        if not _UTC.match(str(entry.get("produced_at", ""))):
            errors.append(f"schema: produced_at non valido per {rel}")
        year = entry.get("last_complete_year")
        if "last_complete_year" in entry and (not isinstance(year, int) or isinstance(year, bool)):
            errors.append(f"schema: last_complete_year non valido per {rel}")
        path = directory / rel
        if not path.is_file():
            errors.append(f"checksum: {rel} assente su disco")
            continue
        if path.stat().st_size != entry.get("bytes"):
            errors.append(f"checksum: dimensione diversa per {rel}")
        if sha256_file(path) != entry.get("sha256"):
            errors.append(f"checksum: sha256 diverso per {rel}")
            continue
        if rel.endswith(".json"):
            try:
                if is_empty_json(path):
                    errors.append(f"contenuto: output vuoto in {rel}")
            except json.JSONDecodeError as exc:
                errors.append(f"contenuto: JSON non valido in {rel} ({exc})")

    # Freschezza delle fonti
    for source in index["inputs"]:
        moment = parse_time(source.get("source_updated_at"))
        label = source.get("id", "?")
        if moment is None:
            warnings.append(f"freschezza: {label} senza data dichiarata")
            continue
        age = (now - moment).total_seconds() / 3600
        if age > max_age_hours:
            message = f"freschezza: {label} aggiornata {age:.1f} h fa (soglia {max_age_hours:g} h)"
            (errors if stale == "error" else warnings).append(message)
    return errors, warnings


# ── Produzione ──────────────────────────────────────────────────────────────

def run(command: list[str], **kwargs) -> None:
    print("$ " + " ".join(command), flush=True)
    subprocess.run(command, cwd=str(ROOT), check=True, **kwargs)


def git_head() -> str:
    return subprocess.run(
        ["git", "-C", str(ROOT), "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()


def check_report(report: Path, data_dir: Path) -> list[str]:
    """I loader invalidati hanno riscritto il loro output? (ex smoke dopo il build)."""
    names = [line.strip() for line in report.read_text(encoding="utf-8").splitlines() if line.strip()]
    return [name for name in names if not (data_dir / f"{name}.json").exists()]


def build(args: argparse.Namespace) -> int:
    from scripts import invalidate_cache, prefetch  # noqa: PLC0415

    now = utc_now()
    out = Path(args.out).resolve()
    base_dir = Path(args.base).resolve() if args.base else None
    base = read_index(base_dir) if base_dir else None
    base_files = {entry["path"]: entry for entry in (base or {}).get("files", [])}
    base_sha = args.base_sha or None
    if base and not (base_sha and _SHA.match(base_sha)):
        print("✗ --base-sha obbligatorio (SHA del commit di snapshots usato come base)", file=sys.stderr)
        return 2
    if base is None and not args.full:
        print("✗ nessuno snapshot di base: il bootstrap è un refresh completo e va chiesto "
              "esplicitamente con --full (avvio manuale di data.yml con full_refresh)", file=sys.stderr)
        return 2
    if out.exists() and any(out.iterdir()):
        print(f"✗ {out} non è vuota", file=sys.stderr)
        return 2
    out.mkdir(parents=True, exist_ok=True)
    data_dir = out / "data"

    # 1. Cartella di lavoro = file dello snapshot precedente (non la cache Actions)
    if base_dir and (base_dir / "data").is_dir():
        shutil.copytree(base_dir / "data", data_dir)

    # 2. Registry: freschezza di ACB e recupero dei data_updated persi
    sys.path.insert(0, str(LOADERS_DIR))
    from _registry import _CACHE_PATH, load_registry  # noqa: PLC0415

    cache_file = Path(_CACHE_PATH)
    cached_before = cache_file.stat().st_mtime if cache_file.exists() else None
    registry = load_registry()
    acquired = registry_acquired_at(cache_file, now)
    origin = "riusato dalla cache" if cached_before is not None and cache_file.exists() \
        and cache_file.stat().st_mtime == cached_before else "scaricato"
    print(f"registry ACB {origin}, acquisito {iso(acquired)}", file=sys.stderr)
    acb = acb_input(registry, now, cache_file, args.max_age_hours, fetched_at=acquired)
    requested = [d.strip() for d in args.datasets.split(",") if d.strip()]
    datasets, note = datasets_to_refresh(base, requested, acb["dataset_last_runs"])
    if note:
        print(note, file=sys.stderr)

    # 3. Invalidazione rispetto al commit dell'ultimo snapshot valido
    report = out.parent / f"{out.name}.report.txt"
    full = args.full or base is None
    command = ["--cache-dir", str(out), "--report", str(report), "--on-shared", "full"]
    if full:
        command.append("--full")
    else:
        command += ["--base", base["source_commit"], "--datasets", ",".join(datasets)]
    if invalidate_cache.main(command) != 0:
        return 1
    names = set(report.read_text(encoding="utf-8").split())
    names |= set(METADATA_LOADERS)  # metadati: sempre freschi, come nel deploy attuale
    loaders = loader_names()
    texts = {n: (LOADERS_DIR / f"{n}.json.py").read_text(encoding="utf-8") for n in loaders}
    current_year = last_complete_year(now.date())
    if not full:
        by_year = year_invalidations(texts, base_files, current_year)
        if by_year:
            print(f"cambio d'anno (ultimo anno completo {current_year}): {len(by_year)} loader "
                  f"da rigenerare: {', '.join(by_year)}", file=sys.stderr)
        names |= set(by_year)
    for name in (*METADATA_LOADERS, *sorted(names)):
        (data_dir / f"{name}.json").unlink(missing_ok=True)
    report.write_text("\n".join(sorted(names)) + "\n", encoding="utf-8")

    # 3b. Pre-flight del traffico GCS (P5), prima di scaricare qualsiasi dato:
    # tetto per coppia loader-file dei soli loader invalidati e delle schede da
    # rigenerare, tetto del full ricalcolato sul perimetro corrente. Oltre la
    # soglia provvisoria la run si ferma qui (fail-closed). Il consuntivo
    # arriva dopo dai log GCS: l'esito P5 resta pendente fino ad allora.
    from scripts import egress_preflight  # noqa: PLC0415

    cards_base = base_dir / "cards" / "cards.json" if base_dir else None
    preflight = egress_preflight.preflight(
        sorted(names), loaders,
        cards_base=cards_base if cards_base and cards_base.exists() else None,
        cards_full=full, cards_only=datasets, limit=args.egress_limit_bytes,
    )
    egress_preflight.write_outputs(preflight, out.parent / f"{out.name}.egress-preflight.json")
    if not preflight["ok"]:
        return 1

    # 4. Loader in parallelo, poi controllo --report nel job dati
    if prefetch.main(["--report", str(report), "--cache-dir", str(data_dir), "--workers", str(args.workers)]) != 0:
        return 1
    missing = check_report(report, data_dir)
    if missing:
        print(f"✗ loader invalidati senza output: {', '.join(missing)}", file=sys.stderr)
        return 1

    # 5. Schede (incrementali sulla base) e progetti
    python = sys.executable
    cards_live = LOADERS_DIR / "cards.json"
    if base_dir and (base_dir / "cards" / "cards.json").exists():
        shutil.copy2(base_dir / "cards" / "cards.json", cards_live)
    cards_cmd = [python, "scripts/build_cards.py"]
    if full:
        cards_cmd.append("--force")
    elif datasets:
        cards_cmd += ["--only", ",".join(datasets)]
    run(cards_cmd)
    run([python, "scripts/build_projects.py"])
    (out / "cards").mkdir()
    shutil.copy2(cards_live, out / "cards" / "cards.json")
    (out / "projects" / "pages").mkdir(parents=True)
    shutil.copy2(LOADERS_DIR / "projects.json", out / "projects" / "projects.json")
    projects_doc = json.loads((out / "projects" / "projects.json").read_text(encoding="utf-8"))
    for slug in project_slugs(projects_doc):
        shutil.copy2(PAGES_DIR / f"{slug}.md", out / "projects" / "pages" / f"{slug}.md")

    # 6. Indice
    sources = loader_sources(texts, acb["dataset_last_runs"])
    expected = expected_files(loaders, projects_doc)
    producers = {"cards": "scripts/build_cards.py", "projects": "scripts/build_projects.py",
                 "project_page": "scripts/build_projects.py"}
    files = []
    for rel, kind in expected.items():
        name = rel[len("data/"):-len(".json")] if kind == "loader" else None
        source_at = sources.get(name) if name else acb["source_updated_at"]
        if name in METADATA_LOADERS or kind != "loader":
            source_at = acb["source_updated_at"]
        year = None
        if name and year_dependent(texts.get(name, "")):
            # rieseguito in questo run (o nuovo): anno corrente; riusato: quello della base
            year = current_year if name in names or full else recorded_year(base_files.get(rel))
        files.append(describe(
            out, rel, kind, f"src/data/{name}.json.py" if name else producers[kind],
            now, base_files.get(rel), base_sha, source_at, year,
        ))
    run_id = int(os.environ.get("GITHUB_RUN_ID") or 0)
    index = {
        "schema_version": SCHEMA_VERSION,
        "snapshot_id": f"{iso(now)}-{run_id}",
        "generated_at": iso(now),
        "producer": {
            "repository": os.environ.get("GITHUB_REPOSITORY", "dataciviclab/data-explorer"),
            "workflow": os.environ.get("GITHUB_WORKFLOW", "local"),
            "run_id": run_id,
            "run_attempt": int(os.environ.get("GITHUB_RUN_ATTEMPT") or 1),
            "trigger": args.trigger,
            "full_refresh": full,
            "datasets": datasets,
        },
        "source_commit": args.source_commit or git_head(),
        "parent_snapshot": base_sha,
        "inputs": [acb],
        "files": files,
        "validation": {"status": "passed", "checks": [
            "schema", "completezza", "checksum", "contenuto", "provenienza", "freschezza", "report",
        ]},
    }
    apply_run(index, base, now, {
        "run_id": run_id,
        "run_attempt": int(os.environ.get("GITHUB_RUN_ATTEMPT") or 1),
        "trigger": args.trigger,
    })
    (out / INDEX).write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    report.unlink(missing_ok=True)

    errors, warnings = validate(out, loaders=loaders, now=now, max_age_hours=args.max_age_hours)
    if not errors:
        # Validazione riuscita: si registra adesso, poi si rivalida l'indice finale.
        mark_validated(index, utc_now())
        (out / INDEX).write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        errors, warnings = validate(out, loaders=loaders, now=now, max_age_hours=args.max_age_hours)
    report_result(errors, warnings)
    reused = sum(1 for f in files if f["reused_from"])
    if not index["last_run"]["data_changed"]:
        print(f"dati invariati rispetto a {base_sha}: generated_at resta {index['generated_at']}, "
              f"si aggiornano last_run e validazione", file=sys.stderr)
    print(f"snapshot {index['snapshot_id']}: {len(files)} file, {reused} invariati, "
          f"{sum(f['bytes'] for f in files) / 1e6:.1f} MB")
    return 1 if errors else 0


def report_result(errors: list[str], warnings: list[str]) -> None:
    """Errori e avvisi come annotazioni GitHub (visibili nel job) e su stderr."""
    in_actions = os.environ.get("GITHUB_ACTIONS") == "true"
    for message in warnings:
        print(f"::warning::{message}" if in_actions else f"! {message}", file=sys.stderr)
    for message in errors:
        print(f"::error::{message}" if in_actions else f"✗ {message}", file=sys.stderr)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary and (errors or warnings):
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write("### Validazione dello snapshot\n\n")
            for message in errors:
                handle.write(f"- ✗ {message}\n")
            for message in warnings:
                handle.write(f"- ! {message}\n")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    sub = parser.add_subparsers(dest="command", required=True)

    b = sub.add_parser("build", help="produce uno snapshot completo in --out")
    b.add_argument("--out", required=True)
    b.add_argument("--base", default="", help="cartella dello snapshot precedente")
    b.add_argument("--base-sha", default="", help="SHA del commit di snapshots usato come base")
    b.add_argument("--full", action="store_true")
    b.add_argument("--datasets", default="")
    b.add_argument("--workers", type=int, default=4)
    b.add_argument("--trigger", default="workflow_dispatch",
                   choices=("schedule", "repository_dispatch", "workflow_dispatch", "push", "bootstrap"))
    b.add_argument("--source-commit", default="")
    b.add_argument("--max-age-hours", type=float, default=26)
    b.add_argument("--egress-limit-bytes", type=int,
                   default=int(os.environ.get("EGRESS_LIMIT_BYTES") or 1_000_000_000),
                   help="soglia del pre-flight P5 (provvisoria: 1 GB)")

    v = sub.add_parser("validate", help="valida uno snapshot")
    v.add_argument("directory")
    v.add_argument("--max-age-hours", type=float, default=26)
    v.add_argument("--stale", choices=("error", "warn"), default="error")

    e = sub.add_parser("expected", help="stampa l'elenco atteso")
    e.add_argument("--projects", default=str(LOADERS_DIR / "projects.json"))

    args = parser.parse_args(argv)
    if args.command == "build":
        return build(args)
    if args.command == "validate":
        errors, warnings = validate(Path(args.directory), max_age_hours=args.max_age_hours, stale=args.stale)
        report_result(errors, warnings)
        print("✓ snapshot valido" if not errors else f"✗ {len(errors)} errori", file=sys.stderr)
        return 1 if errors else 0
    projects_doc = json.loads(Path(args.projects).read_text(encoding="utf-8"))
    for rel, kind in expected_files(loader_names(), projects_doc).items():
        print(f"{kind}\t{rel}")
    return 0


if __name__ == "__main__":
    sys.path.insert(0, str(ROOT))
    raise SystemExit(main())
