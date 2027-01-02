#!/usr/bin/env python3
"""Utility condivisa per data loader Observable Framework.

Legge clean parquet da GCS via DuckDB e produce JSON per il frontend.

I path GCS seguono il path contract canonico definito in:
    lab-connectors/lab_connectors/gcs/paths.py  (paths.json)
Pattern usato: clean_parquet → {slug}/{year}/{slug}_{year}_clean.parquet

Per i dataset di repo dominio (siope, eurostat, conto-annuale, ...) il path
reale può divergere (prefix per repo). In quel caso il loader passa
``location`` (dict dal registry: ``{type, path, multi_file}``) e
``load_dataset`` deriva le refs HTTPS per-anno dal location.

OUTPUT: array JSON di righe aggregate (v1 contract, backward compat).
  Le pagine consumano direttamente l'array.
  TODO (Fase 3): aggiungere metadata years_available/missing in un campo _meta
  senza rompere il contratto array.
"""
import json
import os
import re
import sys

from lab_connectors.duckdb import safe_connect
from lab_connectors.gcs import (
    CLEAN_BUCKET,
    GcsObjectError,
    clean_url,
    expand_glob,
    gs_url,
    https_url,
    location_urls,
    object_exists,
    parse_gs_url,
    resolve,
)
from lab_connectors.http import redact_urls

# GCS_BASE: backward compat per data loader che lo importano direttamente.
# Calcolato dal contratto invece che hardcoded.
GCS_BASE = f"https://storage.googleapis.com/{CLEAN_BUCKET}"

_LOCATION_CACHE: dict[str, dict | None] = {}


def get_location(slug: str) -> dict | None:
    """Location del dataset dal registry ACB, con le partizioni per anno.

    La mappa interna ``_partitions`` accompagna la location (non è un campo del
    contratto GCS): serve a ``_parquet_exists`` per evitare HEAD/listing quando
    il registry dichiara già gli anni pubblicati.
    """
    if slug in _LOCATION_CACHE:
        return _LOCATION_CACHE[slug]
    try:
        from _registry import load_registry
        reg = load_registry()
        for ds in reg.get("datasets", []):
            if ds.get("slug") == slug:
                loc = ds.get("location")
                if isinstance(loc, dict) and ds.get("partitions"):
                    loc = dict(loc)
                    loc["_partitions"] = ds["partitions"]
                _LOCATION_CACHE[slug] = loc
                return loc
    except Exception:
        pass
    _LOCATION_CACHE[slug] = None
    return None


def _signing_enabled() -> bool:
    """True se gli URL CLEAN vanno firmati.

    ``DCL_GCS_SIGNER`` fornisce l'identità della signer; l'interruttore
    esplicito ``DCL_CLEAN_SIGNING`` (``on``/``off``) permette di spegnere la
    firma in CI senza modificare il codice. Se l'interruttore non è impostato
    (sviluppo locale) vale la presenza del solo signer.
    """
    switch = (os.environ.get("DCL_CLEAN_SIGNING") or "").strip().lower()
    if switch in ("off", "false", "0", "no"):
        return False
    if switch not in ("", "on", "true", "1", "yes"):
        return False
    return bool((os.environ.get("DCL_GCS_SIGNER") or "").strip())


def _partition_years(raw: object) -> set[int]:
    years: set[int] = set()
    if isinstance(raw, dict):
        for key in raw:
            text = str(key)
            if text.isdigit() and 1900 <= int(text) <= 2100:
                years.add(int(text))
    return years


def _clean_gs_refs(slug: str, years: list[int], location: dict | None) -> list[str]:
    """URI ``gs://`` dei clean parquet (location del registry o path canonico)."""
    path = _location_path(location)
    if path.startswith("gs://"):
        if "*" not in path:
            return [path]
        if years:
            return [path.replace("*", str(year)) for year in years]
        partitions = _partition_years((location or {}).get("_partitions"))
        if partitions:
            return [path.replace("*", str(year)) for year in sorted(partitions)]
        if _signing_enabled():
            raise RuntimeError(
                f"_util: partizioni mancanti nel registry per {slug!r}: "
                f"impossibile espandere {path!r} senza listing"
            )
        return expand_glob(path, auth=False)
    if not years:
        return []
    return [gs_url("clean", "clean_parquet", slug=slug, year=year) for year in years]


def _signed_clean_refs(slug: str, years: list[int], location: dict | None) -> list[str]:
    """URL CLEAN firmati (V4) per gli anni richiesti; niente listing pubblico."""
    return [clean_url(uri) for uri in _clean_gs_refs(slug, years, location)]

# Regex per il segmento anno in un path (es. "/2024/", "/2026/").
_LOCATION_YEAR = re.compile(r"/(\d{4})/")


def _location_path(location: dict | None) -> str:
    """Path ``gs://`` di una voce location del registry (o stringa vuota)."""
    if not location:
        return ""
    return str(location.get("path") or "")


def _year_of(url: str) -> int | None:
    """Anno dal segmento ``/YYYY/`` di un URL (None se assente)."""
    match = _LOCATION_YEAR.search(url)
    return int(match.group(1)) if match else None


def _canonical_exists(slug: str, year: int) -> bool:
    """HEAD sul path canonico ``{slug}/{year}/{slug}_{year}_clean.parquet``."""
    key = resolve("clean_parquet", slug=slug, year=year)
    return object_exists(CLEAN_BUCKET, key)


def _parquet_exists(slug: str, year: int, location: dict | None = None) -> bool:
    """True se il parquet dell'anno esiste su GCS.

    Se il registry dichiara ``_partitions``, quella mappa è la fonte: nessuna
    HEAD o listing (con signer il controllo è ancora più stretto). Senza
    partizioni: path puntuale → HEAD pubblico (nessuna HEAD con signer),
    glob → listing pubblica solo senza signer. Con signer un glob senza
    partizioni è un errore esplicito, non un ``True`` implicito.
    """
    path = _location_path(location)
    if path.startswith("gs://"):
        partitions = _partition_years((location or {}).get("_partitions"))
        if partitions:
            if "*" in path:
                return year in partitions
            path_year = _year_of(path)
            if path_year is not None:
                return path_year == year and year in partitions
            return True  # file flat: vale per tutti gli anni
        if "*" not in path:
            # Fallback (location senza partizioni): con signer nessuna HEAD
            # anonima, l'anno nel path decide; senza signer HEAD pubblico.
            path_year = _year_of(path)
            if path_year is not None and path_year != year:
                return False
            if _signing_enabled():
                return True
            return object_exists(*parse_gs_url(path))
        if _signing_enabled():
            raise RuntimeError(
                f"_util: partizioni mancanti nel registry per {slug!r}: "
                f"impossibile verificare un glob {path!r} senza listing"
            )
        try:
            urls = location_urls(location)
        except (RuntimeError, GcsObjectError):
            return object_exists(*parse_gs_url(path.replace("*", str(year))))
        return any(_year_of(url) == year for url in urls)
    return _canonical_exists(slug, year)


def _parquet_refs(slug: str, years: list[int], location: dict | None = None) -> list[str]:
    """Refs HTTPS dei parquet per gli anni richiesti.

    Con signer configurato (``DCL_GCS_SIGNER``) gli URL CLEAN sono firmati V4 e
    i glob sono risolti dal registry (o con listing autenticato, mai anonimo).
    Senza signer resta il comportamento pubblico di ``location_urls``.
    """
    if _signing_enabled():
        return _signed_clean_refs(slug, years, location)
    path = _location_path(location)
    if path.startswith("gs://"):
        if "*" not in path:
            return [location_urls(location)[0]]
        if not years:
            partitions = _partition_years((location or {}).get("_partitions"))
            if partitions:
                years = sorted(partitions)
        return location_urls(location, years=years or None)
    return [https_url("clean", "clean_parquet", slug=slug, year=year) for year in years]


def single_file_ref(slug: str, location: dict | None = None) -> str | None:
    """Ref HTTPS di un dataset single-file, solo se il file esiste su GCS.

    ``_parquet_refs`` restituisce il path del registry anche se il file non
    c'è: per un loader single-file serve un HEAD esplicito, altrimenti un
    registry stale produce un errore DuckDB invece di un messaggio leggibile.
    """
    refs = _parquet_refs(slug, [], location)
    if not refs:
        return None
    ref = refs[0]
    if _signing_enabled():
        # Il controllo di esistenza resta al registry/location: nessuna HEAD
        # anonima su un bucket privato (e nessuna rete nella registrazione
        # offline del pre-flight).
        return ref
    try:
        if ref.startswith("https://storage.googleapis.com/"):
            rest = ref[len("https://storage.googleapis.com/") :]
            bucket, _, key = rest.partition("/")
            return ref if object_exists(bucket, key) else None
        if ref.startswith("gs://"):
            return ref if object_exists(*parse_gs_url(ref)) else None
    except GcsObjectError:
        # Rete/permessi: meglio provare a leggere il file che fallire qui.
        return ref
    return ref


def _warn_missing(
    slug: str,
    years: list[int],
    valid_years: list[int],
    location: dict | None = None,
) -> None:
    """Segnala gli anni richiesti che non hanno un parquet.

    Un anno assente non deve sparire in silenzio: la serie si accorcia senza
    errore e nessuno se ne accorge. Il warning rende visibile il disallineamento
    tra il loader e il registry, senza rompere il build.
    """
    missing = [year for year in years if year not in valid_years]
    if not missing:
        return
    path = _location_path(location) or "<path canonico>"
    print(
        f"_util: {slug!r}: anni richiesti senza parquet: {missing} (location: {path})",
        file=sys.stderr,
    )


def _no_parquet(slug: str, years: list[int], location: dict | None = None) -> None:
    """Errore esplicito quando nessun anno richiesto ha un parquet.

    Un loader che scrive ``[]`` produce una pagina vuota senza errore di build:
    il guasto resta invisibile finché qualcuno non apre la pagina. Meglio
    rompere il build e leggere il messaggio.
    """
    path = _location_path(location) or "<path canonico>"
    raise RuntimeError(
        f"_util: nessun parquet per {slug!r} negli anni {years} "
        f"(location: {path}). Aggiorna 'years' nel loader o la location nel "
        "registry: un loader non deve emettere un output vuoto."
    )

def load_dataset(
    slug: str,
    years: list[int] | None,
    group_cols: list[str],
    metric_cols: list[str],
    where: str = "",
    location: dict | None = None,
    ints: list[str] | None = None,
) -> None:
    """
    Legge parquet GCS per un dataset, raggruppa per group_cols,
    somma metric_cols, output JSON su stdout.
    Salta gli anni in cui il parquet non esiste, ma li segnala su stderr:
    un anno assente non deve sparire in silenzio.

    ``years=None`` usa tutti i file dichiarati nella ``location``: è la forma
    corretta per un file multi-anno, dove un anno scritto a mano è una
    duplicazione del dato (e invecchia: vedi il caso emissioni).

    ``location``: dict opzionale dal registry ({type, path, multi_file}).
    Se assente, usa il pattern canonico (dataset-incubator) e ``years`` è
    obbligatorio.

    ``ints``: colonne da emettere come interi. Le fonti a volte le pubblicano
    come stringhe ('1'), e una pagina che confronta ``=== 1`` filtra zero
    righe senza errori di build.

    Output: array JSON di righe aggregate (v1 contract).
    """
    if years is None:
        if not location:
            raise ValueError(
                "_util: years=None richiede 'location' (senza anni non si "
                "deriva il path canonico)"
            )
        refs = _parquet_refs(slug, [], location)
        if not refs:
            _no_parquet(slug, [], location)
    else:
        valid_years = [y for y in years if _parquet_exists(slug, y, location)]
        if not valid_years:
            _no_parquet(slug, years, location)
        _warn_missing(slug, years, valid_years, location)
        refs = _parquet_refs(slug, valid_years, location)
    parquet_refs = " UNION ALL ".join(
        f"SELECT * FROM read_parquet('{ref}')" for ref in refs
    )

    group_sql = ", ".join(group_cols)
    metrics_sql = ", ".join(f"SUM({m}) AS {m}" for m in metric_cols)
    where_sql = f"WHERE {where}" if where else ""

    query = f"""
        SELECT {group_sql}, {metrics_sql}
        FROM ({parquet_refs})
        {where_sql}
        GROUP BY {group_sql}
        ORDER BY {group_sql}
    """

    try:
        with safe_connect() as con:
            rows = con.sql(query).fetchall()
    except Exception as exc:
        raise RuntimeError(redact_urls(str(exc))) from None

    columns = group_cols + metric_cols
    int_cols = set(ints or ())
    data = []
    for row in rows:
        record = {}
        for column, value in zip(columns, row):
            if isinstance(value, float) and value == value and value == int(value):
                value = int(value)
            if isinstance(value, str) and not value.strip():
                value = None
            if column in int_cols and value is not None:
                value = int(float(value)) if isinstance(value, str) else int(value)
            record[column] = value
        data.append(record)

    json.dump(data, sys.stdout, ensure_ascii=False)


def raw_sample(
    slug: str,
    years: list[int],
    limit: int = 5000,
    where: str = "",
    location: dict | None = None,
) -> None:
    """Legge un campione raw di righe dal parquet (senza aggregare).

    Restituisce le righe raw senza aggregare; trend/rank/choropleth vengono
    calcolati a valle nelle pagine. Il loader resta "stupido" e generico.

    Output: array JSON di righe (v1 contract), dedup su chiavi uguali
    per evitare righe duplicate nei glob multi-anno.
    """
    valid_years = [y for y in years if _parquet_exists(slug, y, location)]
    if not valid_years:
        _no_parquet(slug, years, location)
    _warn_missing(slug, years, valid_years, location)

    refs = _parquet_refs(slug, valid_years, location)
    # Campiona casualmente distribuito tra i file per-anno: con LIMIT su un
    # UNION ALL prenderemmo le prime righe del primo file (grafici distorti).
    # USING SAMPLE ROWS dà un campione casuale rappresentativo per anno.
    if len(refs) > 1:
        per_year = max(1, limit // len(refs))
        union = " UNION ALL ".join(
            f"(SELECT * FROM read_parquet('{ref}') USING SAMPLE {per_year} ROWS)" for ref in refs
        )
    else:
        union = " UNION ALL ".join(f"SELECT * FROM read_parquet('{ref}')" for ref in refs)
    where_sql = f"WHERE {where}" if where else ""
    query = f"SELECT * FROM ({union}) {where_sql} LIMIT {limit}"

    try:
        with safe_connect() as con:
            rows = con.sql(query).fetchall()
            columns = [d[0] for d in con.sql(query).description]
    except Exception as exc:
        raise RuntimeError(redact_urls(str(exc))) from None

    data = []
    seen: set[tuple] = set()
    for row in rows:
        key = tuple(row)
        if key in seen:
            continue
        seen.add(key)
        data.append(dict(zip(columns, row)))

    json.dump(data, sys.stdout, ensure_ascii=False)
