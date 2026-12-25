#!/usr/bin/env python3
"""Genera ``catalog/editorial-manifest.json`` — il contratto editoriale DE → ACB.

``agent-context-builder`` (ACB) costruisce ``topic_index.json`` leggendo oggi i
file editoriali di questo repo uno per uno: 45 pagine ``src/dataset/*.md``, 5
schede ``catalog/cards/*/*.yml`` e ``catalog/themes.json``. Il parser del
frontmatter e la lettura delle schede sono duplicati rispetto a quelli usati
dal sito, e ogni cambio di forma in ``src/dataset/`` li rompe in silenzio.

Questo script produce un artifact unico, versionato, che ACB può consumare con
una sola fetch:

- ``themes``: ``catalog/themes.json`` così com'è (schema editoriale stabile),
  compresi gli eventuali ``name_en``, ``description_en``, ``intro_en`` (U-05);
- ``cards``: le schede, con ``dataset`` e i metadati editoriali utili, più
  ``title_en`` e ``description_en`` se la scheda li dichiara (U-05);
- ``pages``: il frontmatter delle pagine, con ``url_slug`` (nome file) e
  ``datasets`` (``dataset_slug`` dichiarato, fallback sul nome file);
- ``provenance``: percorso e ``sha256`` di ogni file usato.

Non contiene dati di pipeline (``clean_rows``, ``marts``, ``usage``): sono di
ACB e rimetterli qui ricrea il ciclo DE → ACB → DE.

Uso:
    python3 scripts/build_editorial_manifest.py            # scrive l'artefatto
    python3 scripts/build_editorial_manifest.py --check    # fallisce se è vecchio
    python3 scripts/build_editorial_manifest.py --dry-run  # stampa il riepilogo
"""

from __future__ import annotations

import hashlib
import json
import re
import sys
from pathlib import Path
from typing import Any

import yaml
from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
PAGES_DIR = ROOT / "src" / "dataset"
CARDS_DIR = ROOT / "catalog" / "cards"
THEMES_PATH = ROOT / "catalog" / "themes.json"
OUTPUT = ROOT / "catalog" / "editorial-manifest.json"
SCHEMA_PATH = ROOT / "catalog" / "editorial-manifest.schema.json"

sys.path.insert(0, str(ROOT / "src" / "data"))

from _registry import card_files  # noqa: E402

SCHEMA_VERSION = 1

# Traduzioni inglesi delle schede (U-05, D-G): opzionali e additive, entrano nel
# contratto solo se scritte nella scheda. Lo schema ne verifica le regole
# (stringa non vuota, campo italiano presente, nessun altro campo `*_en`).
CARD_EN_FIELDS = ("title_en", "description_en")

# Campi del frontmatter che entrano nel contratto. Tutto il resto è corpo
# editoriale della pagina e non serve ad ACB.
PAGE_FIELDS = ("title", "description", "source", "period", "dataset_slug", "status", "data_driven")

_FRONTMATTER = re.compile(r"\A---\s*\n(.*?)\n---\s*(?:\n|\Z)", re.DOTALL)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _frontmatter(path: Path) -> dict[str, Any]:
    """Frontmatter YAML della pagina.

    Fail-closed: frontmatter assente, YAML non valido, mappa vuota o `title`
    mancante sono errori del produttore, non valori da indovinare. Un default
    silenzioso (`title` = slug, `data_driven` = false) pubblicherebbe una
    pagina senza sapere cosa contiene.
    """
    text = path.read_text(encoding="utf-8")
    match = _FRONTMATTER.match(text)
    if not match:
        raise ValueError(f"{path.name}: frontmatter assente (atteso un blocco --- … ---)")
    try:
        data = yaml.safe_load(match.group(1))
    except yaml.YAMLError as exc:
        raise ValueError(f"{path.name}: frontmatter YAML non valido ({exc})") from exc
    if not isinstance(data, dict):
        raise ValueError(f"{path.name}: frontmatter non è una mappa")
    frontmatter = {key: data[key] for key in PAGE_FIELDS if key in data}
    if not str(frontmatter.get("title") or "").strip():
        raise ValueError(f"{path.name}: frontmatter senza title")
    data_driven = frontmatter.get("data_driven")
    if data_driven is not None and not isinstance(data_driven, bool):
        raise ValueError(
            f"{path.name}: data_driven deve essere true o false, non {data_driven!r}"
        )
    return frontmatter


def _text(value: Any) -> str:
    return "" if value is None else str(value)


def _resolve_status(frontmatter: dict[str, Any]) -> str:
    """Stato editoriale della pagina.

    Stessa regola del fetcher ACB: ``status`` dichiarato, altrimenti
    ``published`` se la pagina è data-driven, altrimenti ``active``.
    """
    status = frontmatter.get("status")
    if status:
        return str(status)
    return "published" if frontmatter.get("data_driven") is True else "active"


def build_manifest(
    *,
    pages_dir: Path = PAGES_DIR,
    cards_dir: Path = CARDS_DIR,
    themes_path: Path = THEMES_PATH,
    root: Path = ROOT,
) -> dict[str, Any]:
    """Costruisce il manifest. Funzione pura rispetto al filesystem."""
    provenance: list[dict[str, str]] = []

    themes_raw = json.loads(themes_path.read_text(encoding="utf-8"))
    if not isinstance(themes_raw, dict):
        raise ValueError("catalog/themes.json: atteso un oggetto con l'elenco dei temi")
    themes = themes_raw.get("temi") or themes_raw.get("themes")
    if not isinstance(themes, list) or not themes:
        raise ValueError(
            "catalog/themes.json: manca l'elenco 'temi' (o 'themes') o è vuoto"
        )
    provenance.append(
        {"path": _rel(themes_path, root), "sha256": _sha256(themes_path)}
    )

    pages: list[dict[str, Any]] = []
    for path in sorted(pages_dir.glob("*.md")):
        if path.name.startswith("TEMPLATE"):
            continue
        url_slug = path.stem
        frontmatter = _frontmatter(path)
        dataset_slug = _text(frontmatter.get("dataset_slug"))
        datasets = [dataset_slug] if dataset_slug else [url_slug.replace("-", "_")]
        pages.append(
            {
                "slug": url_slug,
                "url_slug": url_slug,
                "title": _text(frontmatter.get("title")),
                "description": _text(frontmatter.get("description")),
                "datasets": datasets,
                "status": _resolve_status(frontmatter),
                "data_driven": frontmatter.get("data_driven", False) is True,
                "source": _text(frontmatter.get("source")),
                "period": _text(frontmatter.get("period")) or None,
            }
        )
        provenance.append({"path": _rel(path, root), "sha256": _sha256(path)})

    cards: list[dict[str, Any]] = []
    # `card_files` rifiuta i file fuori posto e gli url_slug doppi: ogni YAML
    # sotto `cards_dir` diventa una scheda del manifest, oppure è un errore.
    for path in card_files(cards_dir):
        spec = yaml.safe_load(path.read_text(encoding="utf-8"))
        if not isinstance(spec, dict):
            raise ValueError(f"{path.name}: la scheda non è una mappa")
        if not spec.get("dataset"):
            raise ValueError(f"{path.name}: la scheda non dichiara 'dataset'")
        cards.append(
            {
                "slug": path.stem,
                "dataset": str(spec["dataset"]),
                "title": _text(spec.get("title")),
                "description": _text(spec.get("description")),
                "source": _text(spec.get("source")),
                **{key: _text(spec[key]) for key in CARD_EN_FIELDS if key in spec},
            }
        )
        provenance.append({"path": _rel(path, root), "sha256": _sha256(path)})

    # Un manifest senza schede è valido per ACB, che le toglierebbe dal sito
    # senza errori: zero schede vuol dire cartella sbagliata, non una scelta.
    if not cards:
        raise ValueError("catalog/cards: nessuna scheda trovata")

    cards.sort(key=lambda card: card["dataset"])
    _check_duplicates(pages, cards, themes)

    manifest = {
        "schema_version": SCHEMA_VERSION,
        "themes": themes,
        "cards": cards,
        "pages": pages,
        "provenance": sorted(provenance, key=lambda item: item["path"]),
    }
    _validate_schema(manifest)
    return manifest


def _validate_schema(manifest: dict[str, Any], schema_path: Path = SCHEMA_PATH) -> None:
    """Valida il manifest contro lo schema versionato prima di scriverlo.

    Lo schema vive accanto all'artefatto (``catalog/editorial-manifest.schema.json``)
    e descrive il contratto DE → ACB. Un errore qui è un bug del produttore,
    non un dato da tollerare.
    """
    schema = json.loads(Path(schema_path).read_text(encoding="utf-8"))
    validator = Draft202012Validator(schema)
    errors = sorted(validator.iter_errors(manifest), key=lambda error: list(error.absolute_path))
    if errors:
        first = errors[0]
        where = "/".join(str(part) for part in first.absolute_path) or "<root>"
        raise ValueError(f"manifest non conforme allo schema ({where}): {first.message}")


def _rel(path: Path, root: Path) -> str:
    try:
        return path.relative_to(root).as_posix()
    except ValueError:
        return path.as_posix()


def _check_duplicates(
    pages: list[dict[str, Any]], cards: list[dict[str, Any]], themes: list[dict[str, Any]]
) -> None:
    """Invarianti economiche: slug pagina, dataset delle card e slug tema unici."""
    seen_pages: set[str] = set()
    for page in pages:
        if page["slug"] in seen_pages:
            raise ValueError(f"pagina duplicata: {page['slug']}")
        seen_pages.add(page["slug"])

    seen_cards: set[str] = set()
    for card in cards:
        if card["dataset"] in seen_cards:
            raise ValueError(f"due schede per lo stesso dataset: {card['dataset']}")
        seen_cards.add(card["dataset"])

    seen_themes: set[str] = set()
    for theme in themes:
        slug = str(theme.get("slug") or "")
        if not slug:
            raise ValueError("tema senza slug in catalog/themes.json")
        if slug in seen_themes:
            raise ValueError(f"tema duplicato: {slug}")
        seen_themes.add(slug)


def render(manifest: dict[str, Any]) -> str:
    """Serializzazione deterministica: stesso input → stessi byte."""
    return json.dumps(manifest, ensure_ascii=False, indent=1) + "\n"


def main(argv: list[str]) -> int:
    manifest = build_manifest(
        pages_dir=PAGES_DIR,
        cards_dir=CARDS_DIR,
        themes_path=THEMES_PATH,
        root=ROOT,
    )
    text = render(manifest)

    if "--check" in argv:
        if not OUTPUT.exists():
            print(f"! {_rel(OUTPUT, ROOT)} assente: esegui lo script", file=sys.stderr)
            return 1
        # Confronto sui byte: `read_text` tradurrebbe i fine riga e su Windows
        # un checkout pulito sembrerebbe vecchio.
        if OUTPUT.read_bytes() != text.encode("utf-8"):
            print(
                f"! {_rel(OUTPUT, ROOT)} non è aggiornato: "
                "riesegui scripts/build_editorial_manifest.py",
                file=sys.stderr,
            )
            return 1
        print(f"✓ {_rel(OUTPUT, ROOT)} aggiornato")
        return 0

    summary = (
        f"{len(manifest['pages'])} pagine, {len(manifest['cards'])} schede, "
        f"{len(manifest['themes'])} temi"
    )
    if "--dry-run" in argv:
        print(summary)
        return 0

    OUTPUT.write_bytes(text.encode("utf-8"))
    print(f"✓ {summary} in {_rel(OUTPUT, ROOT)} ({OUTPUT.stat().st_size} byte)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
