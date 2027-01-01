#!/usr/bin/env python3
"""Genera le schede dataset statiche consumate da `/schede/[slug]`.

La cura editoriale vive in `catalog/cards/<registry_source>/<url_slug>.yml`
(opzionale; la cartella è il repository del dataset nel registry): il file
referenzia lo slug del dataset e dichiara **solo** ciò che il catalogo non ha.

La pagina è una composizione di **blocchi** dichiarati nel file (v0: `kpi`,
`series`, `ranking`). Il produttore risolve i dati dai mart e li scrive nel
card JSON: il build del sito non interroga GCS.

Le schede sono **incrementali**: ognuna porta un `fingerprint` degli input
(file editoriale, campi del catalogo usati, `last_run` della pipeline, hash del
produttore). Se il fingerprint non cambia, la scheda precedente viene riusata
così com'è: zero query ai mart. A 100–200 schede un deploy che non le tocca non
costa nulla.

Uso:
    python3 scripts/build_cards.py                 # aggiorna solo ciò che è cambiato
    python3 scripts/build_cards.py --dry-run       # mostra le scelte, non scrive
    python3 scripts/build_cards.py --only anac-bandi-gara,entrate-stato
    python3 scripts/build_cards.py --force         # ignora le schede in cache
    python3 scripts/build_cards.py --new anac_bandi_gara   # stub editoriale
    python3 scripts/build_cards.py --strict-folders  # CI delle PR: cartella errata = errore

`--only` non filtra l'output: **forza** il rebuild di quei dataset e riusa gli
altri (serve a un `data_updated` mirato). Le schede non più dichiarate in
`catalog/cards/` spariscono dall'artefatto.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Callable

import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src" / "data"))

from _registry import build_catalog, card_files, load_registry  # noqa: E402
from _views import jsonable, last_complete_year, latest_run, mart_rows  # noqa: E402

CARDS_DIR = ROOT / "catalog" / "cards"
OUTPUT = ROOT / "src" / "data" / "cards.json"
QUERY_SQL_URL = "https://dataciviclab-dashboard.streamlit.app/Query_SQL"

Fetch = Callable[[str, dict], list[dict]]

ALLOWED_KEYS = {
    "dataset",
    "title",
    "description",
    "source",
    "source_url",
    "license",
    "view",
    "blocks",
    "intro",
    "notes",
    # Traduzioni inglesi opzionali (U-05, D-G): contratto del manifest editoriale
    # (`catalog/editorial-manifest.schema.json`), lette dal catalogo. La scheda
    # generata non le usa ancora: le pagine `/en/data-cards/` arrivano con L3-3.
    "title_en",
    "description_en",
    "intro_en",
    "notes_en",
}

# Campi che vivono nel catalogo: copiarli qui crea drift.
CATALOG_KEYS = {
    "name",
    "period",
    "rows",
    "rows_clean",
    "clean_rows",
    "columns",
    "stage",
    "category",
    "registry_source",
    "source_id",
    "mart_refs",
    "location",
    "slug",
    "url_slug",
}

VIEW_KEYS = {
    "mart",
    "x",
    "y",
    "x_label",
    "y_label",
    "y_format",
    "y2",
    "y2_label",
    "y2_format",
}
VIEW_REQUIRED = {"mart", "x", "y"}

MEASURE_KEYS = {"mart", "x", "y", "label", "format", "delta", "where", "label_en"}

# ── Traduzioni inglesi (U-05 lotto 3, B2) ───────────────────────────────────
# Testi editoriali con versione inglese opzionale `<campo>_en`, per tipo di
# blocco. Additivi: la scheda italiana resta identica, `cards.json` guadagna
# le chiavi `*_en` solo se scritte nella scheda. Nessun effetto su query,
# calcoli o mart. Regola unica del contratto (L3-F07): testo non bianco e
# campo italiano obbligatorio.
CARD_TEXT_EN = ("title", "description", "intro")
BLOCK_TEXT_EN: dict[str, tuple[str, ...]] = {
    "kpi": ("title",),
    "series": ("title", "note", "x_label", "y_label", "secondary_label"),
    "series_by": ("title", "note", "x_label", "y_label", "dimension_label"),
    "composition": ("title", "note", "x_label", "y_label", "by_label"),
    "map": ("title", "note", "dimension_label", "measure_label"),
    "ranking": ("title", "note", "dimension_label", "measure_label"),
}
# Etichetta inglese dell'asse X quando la scheda non ne dichiara una (vedi
# DEFAULT_X_LABEL): stesso default, nell'altra lingua.
DEFAULT_X_LABEL_EN = "Year"

BLOCK_KEYS: dict[str, set[str]] = {
    "kpi": {"type", "title", "measures"},
    "series": {
        "type",
        "title",
        "note",
        "mart",
        "x",
        "x_label",
        "y",
        "y_label",
        "y_format",
        "where",
        # seconda linea già presente nel mart (media UE, media paese)
        "secondary",
        "secondary_label",
        # {column, not_null}: quanti valori distinti di `column` entrano nella
        # seconda linea, per anno (es. i paesi della media UE)
        "secondary_count",
    },
    # più linee: una per valore di `dimension` (forma long x × dimensione × misura)
    "series_by": {
        "type",
        "title",
        "note",
        "mart",
        "x",
        "x_label",
        "y",
        "y_label",
        "y_format",
        "dimension",
        "dimension_label",
        "top",
        "where",
    },
    "composition": {
        "type",
        "title",
        "note",
        "mart",
        "x",
        "x_label",
        "y",
        "y_label",
        "y_format",
        "by",
        "by_label",
        "normalize",
        "where",
    },
    "map": {
        "type",
        "title",
        "note",
        "mart",
        "x",
        # "regioni" (default) | "nuts3" (Europa) | "province" (Italia, join sul codice)
        "level",
        "dimension",
        "dimension_label",
        "measure",
        "measure_label",
        "measure_format",
        # come aggregare più righe per la stessa area dopo `where`:
        # sum (default), avg, median. Con duplicati e nessuna dichiarazione: errore.
        "aggregation",
        "where",
    },
    "ranking": {
        "type",
        "title",
        "note",
        "mart",
        "x",
        "dimension",
        "dimension_label",
        "measure",
        "measure_label",
        "measure_format",
        "top",
        "where",
        # "table" (default) o "bars"
        "view",
        # Lingua dei valori della dimensione (U-05 B2.2, P2): "it" (default) o
        # "en" quando la colonna è già in inglese (es. `geo_label_en` Eurostat).
        "dimension_lang",
        # Colonne con primo e ultimo anno del confronto, per riga (solo senza `x`)
        "first_year",
        "last_year",
    },
}
# Lingue ammesse per `dimension_lang` dei blocchi ranking (default "it").
DIMENSION_LANGS = ("it", "en")
for _kind, _fields in BLOCK_TEXT_EN.items():
    BLOCK_KEYS[_kind] |= {f"{field}_en" for field in _fields}

BLOCK_REQUIRED: dict[str, set[str]] = {
    "kpi": {"measures"},
    "series": {"mart", "x", "y"},
    "series_by": {"mart", "x", "y", "dimension"},
    "composition": {"mart", "x", "y", "by"},
    "map": {"mart", "dimension", "measure"},
    "ranking": {"mart", "dimension", "measure"},
}

DEFAULT_X_LABEL = "Anno"
DEFAULT_FORMAT = "num"
DEFAULT_TOP = 20
MAP_AGGREGATIONS = ("sum", "avg", "median")
MAP_LEVELS = ("regioni", "nuts3", "province")
# Quante serie mostrare se il blocco `series_by` non dichiara `top`.
DEFAULT_SERIES_BY_TOP = 8

# Cambia quando cambia la forma della scheda: invalida tutte le schede.
SCHEMA_VERSION = 2

# Campi del catalogo che finiscono nella scheda: se cambiano, la scheda va rifatta.
FINGERPRINT_ENTRY_KEYS = (
    "slug",
    "url_slug",
    "name",
    "description",
    "category",
    "theme",
    "theme_name",
    "published",
    "period",
    "source",
    "source_id",
    "registry_source",
    "clean_rows",
    "mart_refs",
    "location",
    "columns",
)


# ── Validazione dei file editoriali ─────────────────────────────────────────


def _is_column(value: object) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _validate_period(path: Path, block: dict, errors: list[str]) -> None:
    """`first_year` e `last_year` di una classifica: insieme, e solo senza `x`."""
    declared = [key for key in ("first_year", "last_year") if key in block]
    if not declared:
        return
    if len(declared) < 2 or not all(_is_column(block[key]) for key in declared):
        errors.append(f"{path.name}: blocco ranking, `first_year` e `last_year` vanno dichiarati insieme, con il nome della colonna")
    if block.get("x"):
        errors.append(f"{path.name}: blocco ranking, `first_year` e `last_year` non si usano con `x` (classifica per anno)")


def _validate_secondary_count(path: Path, block: dict, errors: list[str]) -> None:
    """`secondary_count`: {column, not_null}, solo insieme a `secondary`."""
    if "secondary_count" not in block:
        return
    count = block["secondary_count"]
    if not isinstance(count, dict) or set(count) != {"column", "not_null"} or not all(map(_is_column, count.values())):
        errors.append(f"{path.name}: blocco series, `secondary_count` deve essere {{column: colonna, not_null: colonna}}")
    if not block.get("secondary"):
        errors.append(f"{path.name}: blocco series, `secondary_count` richiede `secondary`")


def _validate_view(path: Path, view: dict, entry: dict, errors: list[str]) -> None:
    if not isinstance(view, dict):
        errors.append(f"{path.name}: 'view' deve essere una mappa")
        return
    missing = VIEW_REQUIRED - set(view)
    if missing:
        errors.append(f"{path.name}: view manca {sorted(missing)}")
    unknown = set(view) - VIEW_KEYS
    if unknown:
        errors.append(f"{path.name}: view ha campi non ammessi {sorted(unknown)}")
    _validate_mart(path, view.get("mart"), entry, errors)


def _validate_mart(path: Path, mart: str | None, entry: dict, errors: list[str]) -> None:
    if mart and mart not in (entry.get("mart_refs") or []):
        errors.append(f"{path.name}: mart {mart!r} non tra i mart_refs di {entry['slug']!r}")


def _validate_where(path: Path, where: object, errors: list[str]) -> None:
    """`where` è uguaglianza colonna → scalare o lista di scalari (`in`). Niente operatori, niente SQL."""
    if where is None:
        return
    if not isinstance(where, dict):
        errors.append(f"{path.name}: 'where' deve essere una mappa colonna: valore")
        return
    for key, value in where.items():
        if isinstance(value, list):
            if not value or not all(isinstance(item, (str, int, float, bool)) for item in value):
                errors.append(f"{path.name}: where[{key!r}] deve essere una lista non vuota di scalari")
            continue
        if not isinstance(value, (str, int, float, bool)):
            errors.append(f"{path.name}: where[{key!r}] deve essere uno scalare o una lista di scalari")


def _validate_en(path: Path, source: dict, fields: tuple[str, ...], errors: list[str], where: str) -> None:
    """Regola unica dei campi `*_en` (L3-F07): testo non bianco, italiano presente."""
    for field in fields:
        key = f"{field}_en"
        if key not in source:
            continue
        value, italian = source[key], source.get(field)
        if not isinstance(value, str) or not value.strip():
            errors.append(f"{path.name}: {where}`{key}` deve essere un testo non vuoto")
        if not isinstance(italian, str) or not italian.strip():
            errors.append(f"{path.name}: {where}`{key}` richiede `{field}` in italiano")


def _validate_notes_en(path: Path, raw: dict, errors: list[str]) -> None:
    """`notes_en`: una traduzione per ogni nota italiana, nello stesso ordine."""
    if "notes_en" not in raw:
        return
    notes, notes_en = raw.get("notes"), raw["notes_en"]
    if not isinstance(notes_en, list) or not all(isinstance(n, str) and n.strip() for n in notes_en):
        errors.append(f"{path.name}: `notes_en` deve essere una lista di testi non vuoti")
    elif not isinstance(notes, list) or len(notes) != len(notes_en):
        errors.append(f"{path.name}: `notes_en` deve avere una voce per ogni nota italiana")


def _validate_block(path: Path, block: dict, entry: dict, errors: list[str]) -> None:
    if not isinstance(block, dict):
        errors.append(f"{path.name}: ogni blocco deve essere una mappa")
        return
    kind = block.get("type")
    if kind not in BLOCK_KEYS:
        errors.append(f"{path.name}: tipo blocco non supportato {kind!r} (kpi|series|series_by|composition|map|ranking)")
        return
    missing = BLOCK_REQUIRED[kind] - set(block)
    if missing:
        errors.append(f"{path.name}: blocco {kind} manca {sorted(missing)}")
    unknown = set(block) - BLOCK_KEYS[kind]
    if unknown:
        errors.append(f"{path.name}: blocco {kind} ha campi non ammessi {sorted(unknown)}")
    _validate_en(path, block, BLOCK_TEXT_EN[kind], errors, f"blocco {kind}, ")
    if "dimension_lang" in block and block["dimension_lang"] not in DIMENSION_LANGS:
        errors.append(f"{path.name}: blocco {kind}, `dimension_lang` deve essere uno di {list(DIMENSION_LANGS)}")
    if "aggregation" in block and block["aggregation"] not in MAP_AGGREGATIONS:
        errors.append(f"{path.name}: blocco {kind}, `aggregation` deve essere uno di {list(MAP_AGGREGATIONS)}")
    if kind == "map" and "level" in block and block["level"] not in MAP_LEVELS:
        errors.append(f"{path.name}: blocco map, `level` deve essere uno di {list(MAP_LEVELS)}")
    _validate_where(path, block.get("where"), errors)
    _validate_period(path, block, errors)
    _validate_secondary_count(path, block, errors)
    if kind == "kpi":
        measures = block.get("measures")
        if not isinstance(measures, list) or not measures:
            errors.append(f"{path.name}: blocco kpi richiede 'measures' non vuoto")
            return
        for measure in measures:
            if not isinstance(measure, dict) or {"mart", "x", "y"} - set(measure):
                errors.append(f"{path.name}: misura kpi incompleta (mart/x/y)")
                continue
            unknown = set(measure) - MEASURE_KEYS
            if unknown:
                errors.append(f"{path.name}: misura kpi ha campi non ammessi {sorted(unknown)}")
            _validate_en(path, measure, ("label",), errors, "misura kpi, ")
            _validate_where(path, measure.get("where"), errors)
            _validate_mart(path, measure.get("mart"), entry, errors)
        return
    _validate_mart(path, block.get("mart"), entry, errors)


def load_specs(catalog_by_slug: dict[str, dict]) -> tuple[dict[str, dict], list[str]]:
    """Legge le schede (`card_files`) e valida i contratti. Ritorna (specs, errori)."""
    specs: dict[str, dict] = {}
    errors: list[str] = []
    try:
        paths = card_files(CARDS_DIR)
    except ValueError as exc:
        return specs, [str(exc)]

    for path in paths:
        raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        if not isinstance(raw, dict):
            errors.append(f"{path.name}: il file deve essere una mappa YAML")
            continue

        unknown = set(raw) - ALLOWED_KEYS
        if unknown:
            errors.append(f"{path.name}: campi non ammessi {sorted(unknown)}")
        _validate_en(path, raw, CARD_TEXT_EN, errors, "")
        _validate_notes_en(path, raw, errors)
        duplicated = set(raw) & CATALOG_KEYS
        if duplicated:
            errors.append(
                f"{path.name}: campi che appartengono al catalogo {sorted(duplicated)}"
            )

        slug = raw.get("dataset")
        if not slug:
            errors.append(f"{path.name}: manca 'dataset'")
            continue
        entry = catalog_by_slug.get(str(slug))
        if entry is None:
            errors.append(f"{path.name}: dataset {slug!r} assente dal catalogo ACB")
            continue
        if path.stem != entry["url_slug"]:
            errors.append(f"{path.name}: il nome file dovrebbe essere {entry['url_slug']}.yml")
        if entry["slug"] in specs:
            errors.append(f"{path.name}: dataset {slug!r} già dichiarato in un altro file")

        if raw.get("view") and raw.get("blocks"):
            errors.append(f"{path.name}: usa 'blocks' oppure 'view', non entrambi")

        if raw.get("view") is not None:
            _validate_view(path, raw["view"], entry, errors)

        blocks = raw.get("blocks")
        if blocks is not None:
            if not isinstance(blocks, list) or not blocks:
                errors.append(f"{path.name}: 'blocks' deve essere una lista non vuota")
            else:
                for block in blocks:
                    _validate_block(path, block, entry, errors)

        specs[entry["slug"]] = raw

    return specs, errors


# ── Blocchi: dati dal mart ──────────────────────────────────────────────────


def _where(block: dict) -> dict:
    return block.get("where") or {}


def _apply_where(rows: list[dict], where: dict) -> list[dict]:
    if not where:
        return rows
    def match(row: dict) -> bool:
        for key, value in where.items():
            if isinstance(value, list):
                if row.get(key) not in value:
                    return False
            elif row.get(key) != value:
                return False
        return True
    return [row for row in rows if match(row)]


def _columns(where: dict, **aliases: str) -> dict:
    return {**aliases, **{key: key for key in where}}


def _whole_year(value: object) -> int | None:
    """Anno intero, oppure `None`: niente troncamenti di 2008,5 né testi convertiti."""
    if isinstance(value, bool) or not isinstance(value, (int, float)) or value != value // 1:
        return None
    return int(value)


def _points(rows: list[dict], until: int, *, mart: str = "") -> list[dict]:
    """Serie ordinata, al più fino all'ultimo anno completo.

    Più righe per lo stesso anno dopo `where` sono un errore esplicito: il
    dedup silenzioso pubblicava un numero plausibile ma falso (T-A).
    """
    by_x: dict = {}
    duplicates: set[int] = set()
    for row in rows:
        x, y = row.get("x"), row.get("y")
        if x is None or y is None:
            continue
        year = _whole_year(x)
        if year is None or year > until:
            continue
        if year in by_x:
            duplicates.add(year)
        by_x[year] = {"x": year, "y": y}
    if duplicates:
        sample = ", ".join(str(year) for year in sorted(duplicates)[:3])
        raise ValueError(
            f"{mart or 'series'}: più righe per lo stesso anno dopo where ({sample}); "
            "serve un filtro `where` o un mart con grano unico"
        )
    return [by_x[x] for x in sorted(by_x)]


def _kpi_block(block: dict, fetch: Fetch) -> dict:
    items = []
    until = last_complete_year()
    for measure in block["measures"]:
        where = _where(measure)
        rows = _apply_where(
            fetch(measure["mart"], _columns(where, x=measure["x"], y=measure["y"])), where
        )
        points = _points(rows, until, mart=measure["mart"])
        if not points:
            continue
        last = points[-1]
        voce = {
            "label": measure.get("label") or measure["y"],
            "value": last["y"],
            "format": measure.get("format") or DEFAULT_FORMAT,
            # La serie resta nel blocco: il selettore anno ricalcola valore e
            # delta senza tornare sul mart.
            "series": points,
        }
        if measure.get("delta"):
            voce["delta"] = True
        if measure.get("label_en"):
            voce["label_en"] = measure["label_en"]
        items.append(voce)
    return {"type": "kpi", "title": block.get("title", ""), "items": items}


def _add_secondary_count(block: dict, points: list[dict], rows: list[dict]) -> None:
    """Aggiunge `n` ai punti: valori distinti di `column` con `not_null` presente.

    Stesso `where` del blocco senza il filtro sulla colonna contata: la serie è
    di un paese, la media di tutti. Un punto con la seconda linea ma senza righe
    contate resta senza `n` (mai zero al posto di un dato mancante).
    """
    column = block["secondary_count"]["column"]
    where = {key: value for key, value in _where(block).items() if key != column}
    counted: dict[int, set] = {}
    for row in _apply_where(rows, where):
        year = _whole_year(row.get("x"))
        if year is not None and row.get("_counted") is not None and row.get("_not_null") is not None:
            counted.setdefault(year, set()).add(row["_counted"])
    missing = []
    for point in points:
        if point["s"] is None:
            continue
        if point["x"] in counted:
            point["n"] = len(counted[point["x"]])
        else:
            missing.append(point["x"])
    if missing:
        print(f"  ! {block['mart']}: conteggio della seconda linea assente per {missing}", file=sys.stderr)


def _series_block(block: dict, fetch: Fetch) -> dict:
    where = _where(block)
    aliases = {"x": block["x"], "y": block["y"]}
    # Seconda linea (es. media UE): stessa scansione, colonna in più.
    if block.get("secondary"):
        aliases["s"] = block["secondary"]
    count = block.get("secondary_count")
    if count:
        aliases |= {"_counted": count["column"], "_not_null": count["not_null"]}
    fetched = fetch(block["mart"], _columns(where, **aliases))
    rows = _apply_where(fetched, where)
    if block.get("secondary"):
        per_x: dict = {}
        duplicates: set[int] = set()
        for row in rows:
            x = row.get("x")
            year = _whole_year(x)
            if year is None or year > last_complete_year() or row.get("y") is None:
                continue
            if year in per_x:
                duplicates.add(year)
            per_x[year] = {"x": year, "y": row["y"], "s": row.get("s")}
        if duplicates:
            sample = ", ".join(str(year) for year in sorted(duplicates)[:3])
            raise ValueError(
                f"{block['mart']}: più righe per lo stesso anno dopo where ({sample}); "
                "serve un filtro `where` o un mart con grano unico"
            )
        points = [per_x[x] for x in sorted(per_x)]
        if count:
            _add_secondary_count(block, points, fetched)
    else:
        points = _points(rows, last_complete_year(), mart=block["mart"])
    return {
        "type": "series",
        "title": block.get("title", ""),
        "note": block.get("note", ""),
        "x_label": block.get("x_label") or DEFAULT_X_LABEL,
        "y_label": block.get("y_label") or block["y"],
        "y_format": block.get("y_format") or DEFAULT_FORMAT,
        "secondary_label": block.get("secondary_label", ""),
        "data": points,
    }


def _series_by_block(block: dict, fetch: Fetch) -> dict:
    """Una linea per valore di `dimension` (mart long: x × dimensione × misura).

    `top` limita le serie a quelle più alte nell'ultimo anno completo. Il grano
    `(x, dimension)` deve essere unico dopo `where`: più righe sono un errore
    esplicito, non un'ultima-riga-vince silenziosa.
    """
    where = _where(block)
    rows = _apply_where(
        fetch(
            block["mart"],
            _columns(where, x=block["x"], y=block["y"], group=block["dimension"]),
        ),
        where,
    )
    until = last_complete_year()
    per: dict[tuple[int, str], float] = {}
    duplicates: set[tuple[int, str]] = set()
    for row in rows:
        x, group, value = row.get("x"), row.get("group"), row.get("y")
        if group is None or value is None:
            continue
        year = _whole_year(x)
        if year is None or year > until:
            continue
        key = (year, str(group))
        if key in per:
            duplicates.add(key)
        per[key] = value
    if duplicates:
        sample = ", ".join(f"{group}@{year}" for year, group in sorted(duplicates)[:3])
        raise ValueError(
            f"series_by {block['mart']}: più righe per (x, {block['dimension']}) dopo where ({sample}); "
            "serve un grano unico o un filtro `where`"
        )
    years = sorted({year for year, _ in per})
    last_year = years[-1] if years else None
    groups = sorted({group for _, group in per})
    if last_year is not None:
        groups.sort(key=lambda group: (-per.get((last_year, group), float("-inf")), group))
    top = int(block.get("top") or DEFAULT_SERIES_BY_TOP)
    groups = groups[:top]
    selected = set(groups)
    data = [
        {"x": year, "group": group, "y": per[(year, group)]}
        for year, group in sorted(per)
        if group in selected
    ]
    return {
        "type": "series_by",
        "title": block.get("title", ""),
        "note": block.get("note", ""),
        "x_label": block.get("x_label") or DEFAULT_X_LABEL,
        "y_label": block.get("y_label") or block["y"],
        "y_format": block.get("y_format") or DEFAULT_FORMAT,
        "dimension_label": block.get("dimension_label") or block["dimension"],
        "groups": groups,
        "data": data,
    }


def _composition_block(block: dict, fetch: Fetch) -> dict:
    where = _where(block)
    rows = _apply_where(
        fetch(
            block["mart"],
            _columns(where, x=block["x"], group=block["by"], y=block["y"]),
        ),
        where,
    )
    until = last_complete_year()
    totals: dict[tuple[int, str], float] = {}
    for row in rows:
        x, group, value = row.get("x"), row.get("group"), row.get("y")
        if x is None or group is None or value is None:
            continue
        if not isinstance(x, (int, float)) or x > until:
            continue
        key = (int(x), str(group))
        totals[key] = totals.get(key, 0) + value
    data = [
        {"x": x, "group": group, "y": value}
        for (x, group), value in sorted(totals.items())
    ]
    groups = sorted({point["group"] for point in data})
    return {
        "type": "composition",
        "title": block.get("title", ""),
        "note": block.get("note", ""),
        "x_label": block.get("x_label") or DEFAULT_X_LABEL,
        "y_label": block.get("y_label") or "Quota",
        "y_format": block.get("y_format") or DEFAULT_FORMAT,
        "by_label": block.get("by_label") or block["by"],
        "normalize": bool(block.get("normalize", True)),
        "groups": groups,
        "data": data,
    }


def _aggregate_map_values(values: list[float], mode: str) -> float:
    if mode == "sum":
        return sum(values)
    if mode == "avg":
        return sum(values) / len(values)
    ordered = sorted(values)
    mid = len(ordered) // 2
    return ordered[mid] if len(ordered) % 2 else (ordered[mid - 1] + ordered[mid]) / 2


def _map_block(block: dict, fetch: Fetch) -> dict:
    where = _where(block)
    columns = _columns(where, region=block["dimension"], value=block["measure"])
    if block.get("x"):
        columns["x"] = block["x"]
    rows = _apply_where(fetch(block["mart"], columns), where)
    year = None
    if block.get("x"):
        years = [
            _whole_year(row["x"])
            for row in rows
            if _whole_year(row.get("x")) is not None and row["x"] <= last_complete_year()
        ]
        if years:
            year = max(years)
            rows = [row for row in rows if _whole_year(row.get("x")) == year]
    per_region: dict[str, list[float]] = {}
    for row in rows:
        region, value = row.get("region"), row.get("value")
        if region is None or value is None:
            continue
        per_region.setdefault(str(region), []).append(value)
    declared = block.get("aggregation")
    duplicates = sorted(region for region, values in per_region.items() if len(values) > 1)
    if duplicates and declared is None:
        sample = ", ".join(duplicates[:3])
        raise ValueError(
            f"map {block['mart']}: più righe per la stessa area dopo where ({sample}); "
            "dichiara `aggregation` (sum|avg|median) o filtra con `where`"
        )
    aggregation = declared or "sum"
    totals = {
        region: _aggregate_map_values(values, aggregation)
        for region, values in per_region.items()
    }
    return {
        "type": "map",
        "title": block.get("title", ""),
        "note": block.get("note", ""),
        "year": year,
        "level": block.get("level") or "regioni",
        "aggregation": aggregation,
        "dimension_label": block.get("dimension_label") or block["dimension"],
        "measure_label": block.get("measure_label") or block["measure"],
        "measure_format": block.get("measure_format") or DEFAULT_FORMAT,
        "data": [{"region": region, "value": value} for region, value in sorted(totals.items())],
    }


def _add_period(block: dict, data: list[dict]) -> None:
    """Sostituisce `_first`/`_last` con `first_year`/`last_year`, se validi.

    Un periodo assente, non intero o rovesciato non entra nella riga: la riga
    resta (il valore c'è) e la pagina non mostra la colonna, che richiede il
    periodo in ogni riga.
    """
    invalid = []
    for row in data:
        first, last = _whole_year(row.pop("_first")), _whole_year(row.pop("_last"))
        if first is None or last is None or first > last:
            invalid.append(str(row["label"]))
        else:
            row |= {"first_year": first, "last_year": last}
    if invalid:
        print(f"  ! {block['mart']}: periodo non valido per {invalid}", file=sys.stderr)


def _ranking_block(block: dict, fetch: Fetch) -> dict:
    where = _where(block)
    columns = _columns(where, label=block["dimension"], value=block["measure"])
    periodo = bool(block.get("first_year"))
    if periodo:
        columns |= {"_first": block["first_year"], "_last": block["last_year"]}
    if block.get("x"):
        columns["x"] = block["x"]
    rows = _apply_where(fetch(block["mart"], columns), where)
    # Stesso perimetro di serie e KPI: l'anno in corso è una partizione
    # parziale, non entra né in `data` né nel selettore anno (che si costruisce
    # dai ranking). Prima restava solo qui, e la classifica mostrava un anno
    # incompleto mentre la serie lo escludeva.
    completo = last_complete_year()
    year = None
    if block.get("x"):
        years = [row["x"] for row in rows if isinstance(row.get("x"), (int, float))]
        years = [int(y) for y in years if y <= completo]
        if years:
            year = max(years)
    data = []
    senza_anno = 0
    for row in rows:
        if row.get("label") is None or row.get("value") is None:
            continue
        voce = {"label": row["label"], "value": row["value"]}
        if periodo:
            voce |= {"_first": row.get("_first"), "_last": row.get("_last")}
        if block.get("x"):
            x = row.get("x")
            if not isinstance(x, (int, float)):
                # Un ranking per anno senza anno non ha posto in `data`: qui
                # `per_anno.setdefault(row["year"], …)` faceva esplodere il
                # build con KeyError, e con lui l'intera scheda.
                senza_anno += 1
                continue
            if int(x) > completo:
                continue
            voce["year"] = int(x)
        data.append(voce)
    if senza_anno:
        print(
            f"  ! {block['mart']}: {senza_anno} righe senza anno escluse dalla classifica",
            file=sys.stderr,
        )
    top = int(block.get("top") or DEFAULT_TOP)
    if block.get("x"):
        # Top N **per anno**: il selettore anno deve poter cambiare senza
        # tornare sul mart.
        per_anno: dict = {}
        for row in data:
            per_anno.setdefault(row["year"], []).append(row)
        data = [
            r
            for gruppo in per_anno.values()
            for r in sorted(gruppo, key=lambda r: r["value"], reverse=True)[:top]
        ]
    else:
        data.sort(key=lambda row: row["value"], reverse=True)
        data = data[:top]
    if periodo:
        _add_period(block, data)
    return {
        "type": "ranking",
        "title": block.get("title", ""),
        "note": block.get("note", ""),
        "year": year,
        "dimension_label": block.get("dimension_label") or block["dimension"],
        "measure_label": block.get("measure_label") or block["measure"],
        "measure_format": block.get("measure_format") or DEFAULT_FORMAT,
        "view": block.get("view") or "table",
        "data": data,
    }


def _legacy_blocks(spec: dict) -> list[dict]:
    """`view` (formato singolo) → kpi + series. Compatibilità con i file v0."""
    view = spec.get("view")
    if not view:
        return []
    measures = [
        {
            "mart": view["mart"],
            "x": view["x"],
            "y": view["y"],
            "label": view.get("y_label"),
            "format": view.get("y_format"),
            "delta": True,
        }
    ]
    if view.get("y2"):
        measures.append(
            {
                "mart": view["mart"],
                "x": view["x"],
                "y": view["y2"],
                "label": view.get("y2_label"),
                "format": view.get("y2_format"),
            }
        )
    return [
        {"type": "kpi", "measures": measures},
        {
            "type": "series",
            "mart": view["mart"],
            "x": view["x"],
            "y": view["y"],
            "x_label": view.get("x_label"),
            "y_label": view.get("y_label"),
            "y_format": view.get("y_format"),
        },
    ]


def _spec_blocks(spec: dict) -> list[dict]:
    return spec["blocks"] if spec.get("blocks") is not None else _legacy_blocks(spec)


def _marts_used(spec: dict) -> list[str]:
    marts: set[str] = set()
    for block in _spec_blocks(spec):
        if block.get("type") == "kpi":
            marts.update(measure["mart"] for measure in block["measures"])
        elif block.get("mart"):
            marts.add(block["mart"])
    return sorted(marts)


def _block_en(block: dict) -> dict:
    """Testi inglesi di un blocco, solo se scritti (più l'asse X predefinito), e lingua dei valori."""
    out = {f"{field}_en": block[f"{field}_en"] for field in BLOCK_TEXT_EN.get(block["type"], ()) if block.get(f"{field}_en")}
    if block["type"] in ("series", "series_by", "composition") and not block.get("x_label"):
        out["x_label_en"] = DEFAULT_X_LABEL_EN
    # Lingua dei valori della dimensione: solo se dichiarata (assente = "it").
    if block["type"] == "ranking" and block.get("dimension_lang"):
        out["dimension_lang"] = block["dimension_lang"]
    return out


def _build_blocks(spec: dict, fetch: Fetch) -> list[dict]:
    built = []
    for block in _spec_blocks(spec):
        kind = block["type"]
        if kind == "kpi":
            built.append(_kpi_block(block, fetch))
        elif kind == "series":
            built.append(_series_block(block, fetch))
        elif kind == "series_by":
            built.append(_series_by_block(block, fetch))
        elif kind == "composition":
            built.append(_composition_block(block, fetch))
        elif kind == "map":
            built.append(_map_block(block, fetch))
        elif kind == "ranking":
            built.append(_ranking_block(block, fetch))
        else:
            continue
        built[-1].update(_block_en(block))
    return built


# ── Costruzione della scheda ────────────────────────────────────────────────


def _links(entry: dict) -> dict:
    path = (entry.get("location") or {}).get("path") or ""
    repo = entry.get("registry_source") or ""
    return {
        "pipeline": f"https://github.com/dataciviclab/{repo}" if repo else "",
        "parquet": path.replace("gs://", "https://storage.googleapis.com/"),
        "query": QUERY_SQL_URL,
    }


# Avvisi della scheda (U-05 lotto 3, B2, P3): codice stabile e indipendente
# dalla lingua, testo italiano invariato. La pagina inglese traduce i codici
# noti e mostra il testo italiano marcato per quelli sconosciuti.
def _warning_items(card: dict, spec: dict) -> list[tuple[str, str]]:
    items = []
    if not card["description"]:
        items.append(("missing_description", "Descrizione del dataset non disponibile."))
    if not card["source"]:
        items.append(("missing_source", f"Nome della fonte non disponibile (source_id: {card['source_id']})."))
    if not card["license"]:
        items.append(("missing_license", "Licenza non dichiarata."))
    if not spec.get("title"):
        items.append(("missing_title", "Titolo editoriale non dichiarato: uso il nome del catalogo."))
    if not card["blocks"]:
        items.append(("no_blocks", "Nessun blocco dichiarato: scheda senza grafici."))
    if not card["links"]["parquet"]:
        items.append(("missing_parquet", "Percorso del parquet clean non disponibile."))
    return items


def _warnings(card: dict, spec: dict) -> list[str]:
    return [text for _, text in _warning_items(card, spec)]


def build_card(entry: dict, spec: dict, fetch: Fetch, *, fingerprint: str = "") -> dict:
    """Compone la scheda: catalogo + override editoriali + blocchi dai mart."""
    card = {
        "slug": entry["slug"],
        "url_slug": entry["url_slug"],
        "name": spec.get("title") or entry.get("name") or entry["slug"],
        "description": spec.get("description") or entry.get("description") or "",
        "intro": spec.get("intro") or "",
        "notes": [str(note) for note in spec.get("notes") or []],
        "category": entry.get("category", ""),
        "theme": entry.get("theme", ""),
        "theme_name": entry.get("theme_name", ""),
        "published": bool(entry.get("published", entry.get("stage") == "published")),
        "period": entry.get("period") or {},
        "source": spec.get("source") or entry.get("source") or "",
        "source_url": spec.get("source_url") or "",
        "license": spec.get("license") or "",
        "source_id": entry.get("source_id", ""),
        "registry_source": entry.get("registry_source", ""),
        "rows_clean": entry.get("clean_rows"),
        "generated_at": datetime.now(UTC).isoformat(timespec="seconds"),
        "fingerprint": fingerprint,
        "marts": _marts_used(spec),
        "blocks": _build_blocks(spec, fetch),
        "dictionary": entry.get("columns") or [],
        "links": _links(entry),
        "run": latest_run(entry["slug"]) or None,
    }
    items = _warning_items(card, spec)
    card["warnings"] = [text for _, text in items]
    # Additivi (U-05 lotto 3, B2): codici degli avvisi e testi inglesi scritti
    # nella scheda; il resto della scheda italiana non cambia.
    card["warning_codes"] = [code for code, _ in items]
    for field in CARD_TEXT_EN:
        if spec.get(f"{field}_en"):
            card[f"{'name' if field == 'title' else field}_en"] = spec[f"{field}_en"]
    if spec.get("notes_en"):
        card["notes_en"] = [str(note) for note in spec["notes_en"]]
    if entry.get("theme_name_en"):
        card["theme_name_en"] = entry["theme_name_en"]
    return card


# ── Fingerprint e riuso (schede incrementali) ───────────────────────────────


def _card_path(url_slug: str) -> Path | None:
    """File della scheda, in qualunque cartella si trovi (stesso confronto di `card_files`)."""
    return next((path for path in card_files(CARDS_DIR) if path.stem.lower() == url_slug.lower()), None)


def misplaced_cards(specs: dict[str, dict], by_slug: dict[str, dict]) -> list[str]:
    """Schede in una cartella diversa dal `registry_source` del dataset.

    Separato da `load_specs`: se un dataset cambia repository in ACB è una
    questione di ordine, non di dati. Errore nella CI delle PR
    (`--strict-folders`), avviso nella giornaliera (DE#390, D2).
    """
    out: list[str] = []
    for slug in sorted(specs):
        entry = by_slug[slug]
        path = _card_path(entry["url_slug"])
        expected = entry.get("registry_source") or ""
        if path is not None and path.parent.name != expected:
            out.append(
                f"{path.relative_to(CARDS_DIR).as_posix()}: il registry_source di {slug!r} è "
                f"{expected or 'assente'!r}, la scheda va in {expected or '<registry_source>'}/{path.name}"
            )
    return out


def _spec_text(entry: dict) -> str:
    """File editoriale grezzo: ogni modifica deve invalidare la scheda.

    Dal percorso trovato, non da quello atteso: con una cartella non allineata
    il testo uscirebbe dal fingerprint senza errori.
    """
    path = _card_path(entry["url_slug"])
    if path is None:
        raise FileNotFoundError(f"catalog/cards: nessuna scheda {entry['url_slug']!r}")
    return path.read_text(encoding="utf-8")


@lru_cache(maxsize=1)
def producer_version() -> str:
    """Hash del produttore + contratti dati: cambia il codice, cambiano le schede."""
    digest = hashlib.sha256()
    for path in (
        Path(__file__).resolve(),
        ROOT / "src" / "data" / "_views.py",
        ROOT / "src" / "data" / "_registry.py",
    ):
        digest.update(path.read_bytes())
    return digest.hexdigest()[:16]


def card_fingerprint(entry: dict, spec_text: str, *, producer: str = "") -> str:
    """Identità della scheda: stessi input ⇒ stesso fingerprint ⇒ si riusa.

    Input: contratto del produttore, file editoriale, campi del catalogo usati
    dalla scheda, ultima esecuzione della pipeline (``last_run``) e ultimo anno
    completo (a gennaio le serie cambiano perimetro).
    """
    payload = {
        "schema": SCHEMA_VERSION,
        "producer": producer or producer_version(),
        "spec": spec_text,
        "dataset": {key: entry.get(key) for key in FINGERPRINT_ENTRY_KEYS},
        "run": latest_run(entry["slug"]),
        "last_complete_year": last_complete_year(),
    }
    serialized = json.dumps(jsonable(payload), sort_keys=True, ensure_ascii=False)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:32]


def load_cards(path: Path | None = None) -> dict[str, dict]:
    """Schede già generate (artefatto): base per il riuso incrementale."""
    try:
        data = json.loads((path or OUTPUT).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def build_all(
    specs: dict[str, dict],
    by_slug: dict[str, dict],
    previous: dict[str, dict],
    fetch: Fetch,
    *,
    force: bool = False,
    only: frozenset[str] = frozenset(),
    producer: str = "",
) -> tuple[dict[str, dict], list[dict]]:
    """Costruisce le schede riusando quelle il cui fingerprint non è cambiato.

    ``only`` non filtra l'output: forza il rebuild di quei dataset e riusa gli
    altri. Le schede non più dichiarate in ``catalog/cards/`` non entrano
    nell'artefatto (niente code morte).
    """
    cards: dict[str, dict] = {}
    report: list[dict] = []
    producer = producer or producer_version()

    for slug, spec in sorted(specs.items()):
        entry = by_slug[slug]
        url_slug = entry["url_slug"]
        fingerprint = card_fingerprint(entry, _spec_text(entry), producer=producer)
        forced = force or slug in only or url_slug in only
        cached = previous.get(url_slug)
        if not forced and isinstance(cached, dict) and cached.get("fingerprint") == fingerprint:
            card, state = cached, "riuso"
        else:
            card, state = build_card(entry, spec, fetch, fingerprint=fingerprint), "query"
        cards[url_slug] = card
        blocks = card.get("blocks") or []
        report.append(
            {
                "url_slug": url_slug,
                "name": card.get("name", ""),
                "blocks": len(blocks),
                "marts": len(card.get("marts") or []),
                "points": sum(
                    len(block.get("data") or [])
                    for block in blocks
                    if block.get("type") in ("series", "series_by")
                ),
                "state": state,
            }
        )
    return cards, report


# ── CLI ─────────────────────────────────────────────────────────────────────


def _catalog() -> tuple[list[dict], dict[str, dict]]:
    datasets = build_catalog(load_registry())["datasets"]
    return datasets, {entry["slug"]: entry for entry in datasets}


def _find_entry(datasets: list[dict], key: str) -> dict | None:
    for entry in datasets:
        if key in (entry["slug"], entry["url_slug"]):
            return entry
    return None


def _mart_fetch() -> Fetch:
    cache: dict[tuple, list[dict]] = {}

    def fetch(mart: str, columns: dict) -> list[dict]:
        key = (mart, tuple(sorted(columns.items())))
        if key not in cache:
            cache[key] = mart_rows(mart, select=columns)
        return cache[key]

    return fetch


def new_stub(datasets: list[dict], key: str) -> int:
    entry = _find_entry(datasets, key)
    if entry is None:
        print(f"! {key!r}: dataset assente dal catalogo ACB", file=sys.stderr)
        return 1
    try:
        existing = _card_path(entry["url_slug"])
    except ValueError as exc:
        print(f"! {exc}", file=sys.stderr)
        return 1
    if existing is not None:
        print(f"! catalog/cards/{existing.relative_to(CARDS_DIR).as_posix()} esiste già", file=sys.stderr)
        return 1
    folder = entry.get("registry_source") or ""
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]*", folder):
        print(f"! {key!r}: registry_source {folder!r} non utilizzabile come cartella", file=sys.stderr)
        return 1
    path = CARDS_DIR / folder / f"{entry['url_slug']}.yml"
    path.parent.mkdir(parents=True, exist_ok=True)
    marts = entry.get("mart_refs") or []
    lines = [
        f"# Scheda editoriale — {entry['url_slug']}",
        "# Compila solo ciò che il catalogo non ha: titolo, intro, note,",
        "# e i blocchi (kpi/series/ranking). Metadati e colonne dal catalogo.",
        f"dataset: {entry['slug']}",
        '# title: "..."',
        '# intro: "..."',
        "# blocks:",
        "#   - type: series",
        f"#     mart: {marts[0] if marts else '<mart>'}" ,
        "#     x: anno",
        "#     y: <misura>",
    ]
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"✓ creato catalog/cards/{path.relative_to(CARDS_DIR).as_posix()}")
    return 0



def require_client_name() -> bool:
    """Identità obbligatoria per chi legge GCS (U-02, accordo su platform-prototype#4):
    senza `DCL_CLIENT_NAME` valido lab-connectors userebbe `dcl-unknown/0`,
    non attribuibile nei log. Nessun ripiego: il comando si ferma."""
    value = (os.environ.get("DCL_CLIENT_NAME") or "").strip()
    if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._/-]{0,80}", value) and not value.startswith("dcl-unknown"):
        return True
    print("✗ DCL_CLIENT_NAME assente o non valido: questo comando legge dati GCS e deve essere attribuibile "
          "(es. DCL_CLIENT_NAME=dcl-locale-<nome>/1)", file=sys.stderr)
    return False

def main(argv: list[str]) -> int:
    datasets, by_slug = _catalog()

    if "--new" in argv:
        index = argv.index("--new")
        if index + 1 >= len(argv):
            print("! --new richiede uno slug", file=sys.stderr)
            return 1
        return new_stub(datasets, argv[index + 1])

    if not require_client_name():
        return 1

    only: set[str] = set()
    if "--only" in argv:
        index = argv.index("--only")
        if index + 1 >= len(argv):
            print("! --only richiede una lista di slug", file=sys.stderr)
            return 1
        only = {part.strip() for part in argv[index + 1].split(",") if part.strip()}

    specs, errors = load_specs(by_slug)
    if errors:
        for error in errors:
            print(f"! {error}", file=sys.stderr)
        return 1

    strict = "--strict-folders" in argv
    misplaced = misplaced_cards(specs, by_slug)
    for message in misplaced:
        annotate = os.environ.get("GITHUB_ACTIONS") == "true"
        prefix = f"::{'error' if strict else 'warning'}::" if annotate else "! "
        print(f"{prefix}{message}", file=sys.stderr)
    if misplaced and strict:
        return 1

    dry_run = "--dry-run" in argv
    force = "--force" in argv or "--refresh" in argv
    fetch = _mart_fetch()
    cards, report = build_all(
        specs,
        by_slug,
        load_cards(),
        fetch,
        force=force,
        only=frozenset(only),
        producer=producer_version(),
    )
    reused = sum(1 for row in report if row["state"] == "riuso")

    if dry_run:
        print(f"{'scheda':26s} {'blocchi':>7s} {'mart':>4s} {'punti':>5s}  {'stato':6s} titolo")
        for row in report:
            print(
                f"{row['url_slug']:26s} {row['blocks']:7d} {row['marts']:4d} "
                f"{row['points']:5d}  {row['state']:6s} {row['name']}"
            )
        with_blocks = sum(1 for card in cards.values() if card.get("blocks"))
        print(f"\n{len(report)} schede; {reused} da cache; {with_blocks} con blocchi")
        return 0

    OUTPUT.write_text(json.dumps(jsonable(cards), ensure_ascii=False, indent=1), encoding="utf-8")
    print(
        f"✓ {len(cards) - reused} aggiornate, {reused} riusate "
        f"in {OUTPUT.relative_to(ROOT)} ({OUTPUT.stat().st_size} byte)"
    )
    for row in report:
        print(
            f"  · {row['url_slug']}: {row['blocks']} blocchi, {row['marts']} mart, "
            f"{row['points']} punti [{row['state']}]"
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
