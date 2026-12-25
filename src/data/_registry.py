#!/usr/bin/env python3
"""Registry fusion via ACB → catalogo e temi explorer.

Helper condiviso dai data loader `catalog.json.py` e `themes.json.py`.

Consuma `topic_index.json` generato da agent-context-builder (ACB) come
single source of truth per i dataset di TUTTI i repo del Lab. ACB fonde
i registry.json di ogni repo, applica dedup e produce un indice aggregato.

Questo modulo aggiunge solo la logica editoriale-specifica di explorer:
- URL slug pubblici (override editoriali) — fonte unica: lab_connectors.registry.to_url_slug
- Temi da catalog/themes.json (config editoriale)
- Risoluzione pagine esistenti in src/dataset/

## Flusso dati

ACB (context branch)
  → topic_index.json (datasets{} raggruppati per source, con location, columns, registry_source)
  → _registry.load_registry() (flat list + signals_by_id)
  → build_catalog() / build_themes()
  → catalog.json.py / themes.json.py (Observable Framework data loaders)
"""
import json
import os
import re
import time
from pathlib import Path

import requests
import yaml
from lab_connectors.registry import to_url_slug

# ROOT: repo root, calcolato da __file__ per non dipendere dal cwd
# (questo file sta in src/data/, quindi 3 livelli sopra).
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
THEMES_CONFIG_PATH = os.path.join(ROOT, "catalog", "themes.json")
PAGES_DIR = os.path.join(ROOT, "src", "dataset")
CARDS_DIR = os.path.join(ROOT, "catalog", "cards")

_CARD_SLUG = re.compile(r"^dataset:\s*([A-Za-z0-9_\-]+)", re.MULTILINE)
_CARD_DESCRIPTION = re.compile(r"^description:\s*(.+)$", re.MULTILINE)

# Campi editoriali con traduzione inglese opzionale `<campo>_en` (U-05, D-G):
# additivi, scritti nelle fonti editoriali dopo la revisione di Matteo, mai
# tradotti a runtime. Assenti = l'interfaccia inglese mostra l'italiano marcato.
THEME_EN_FIELDS = ("name", "description", "intro")


CARD_EN_FIELDS = ("title", "description")


def en_fields(source: dict, fields: tuple[str, ...], where: str = "") -> dict[str, str]:
    """`<campo>_en` di ``source``, nell'ordine di ``fields``.

    Regola unica del contratto (L3-F07), uguale allo schema del manifest e agli
    override dei progetti: un `*_en` presente deve essere un testo con almeno un
    carattere non bianco e richiede il campo italiano non vuoto; altrimenti è
    un errore, non un campo da ignorare.
    """
    out: dict[str, str] = {}
    for field in fields:
        key = f"{field}_en"
        if key not in source:
            continue
        value = source[key]
        if not isinstance(value, str) or not value.strip():
            raise ValueError(f"{where}: `{key}` deve essere un testo non vuoto")
        italian = source.get(field)
        if not isinstance(italian, str) or not italian.strip():
            raise ValueError(f"{where}: `{key}` richiede `{field}` in italiano")
        out[key] = value
    return out

# Local cache for topic_index.json — avoids N HTTP requests (one per loader).
_CACHE_DIR = os.path.join(ROOT, ".observable", "cache")
_CACHE_PATH = os.path.join(_CACHE_DIR, "topic_index.json")
_CACHE_TTL = 3600  # 1 hour

# ACB topic_index.json — single source of truth per i registry fusion.
ACB_TOPIC_INDEX_URL = (
    "https://raw.githubusercontent.com/dataciviclab/"
    "agent-context-builder/context/topic_index.json"
)

# Cache di processo: il registry viene caricato una volta per processo.
_REGISTRY_CACHE: dict | None = None


def fetch_json(url: str) -> dict:
    """Fetch JSON with local file cache to avoid N HTTP requests per build."""
    # Try local cache first
    if os.path.exists(_CACHE_PATH):
        try:
            age = time.time() - os.path.getmtime(_CACHE_PATH)
            if age < _CACHE_TTL:
                with open(_CACHE_PATH, encoding="utf-8") as f:
                    return json.load(f)
        except Exception:
            pass

    # Fetch from remote
    r = requests.get(url, timeout=20)
    r.raise_for_status()
    data = r.json()

    # Write to cache (best-effort)
    try:
        os.makedirs(_CACHE_DIR, exist_ok=True)
        with open(_CACHE_PATH, "w", encoding="utf-8") as f:
            json.dump(data, f)
    except Exception:
        pass

    return data


def load_registry() -> dict:
    """Carica topic_index.json da ACB e produce un flat registry (cache di processo).

    Ritorna un dict con la forma attesa da build_catalog() e build_themes():
      - datasets[]: flat list con tutti i dataset, ognuno con
        slug, name, description, stage, period, source, source_id,
        category, tags, registry_source, location, columns, clean_rows
      - signals_by_id: dict slug → run info (per clean_rows in build_catalog)
      - repos/by_repo/domains/analyses: navigazione per repo (progetti)
      - updated_at: timestamp di generazione di topic_index.json
    """
    global _REGISTRY_CACHE
    if _REGISTRY_CACHE is not None:
        return _REGISTRY_CACHE

    data = fetch_json(ACB_TOPIC_INDEX_URL)

    # Flatten datasets: topic_index li raggruppa per source, noi serviamo flat
    flat_datasets: list[dict] = []
    for source, ds_list in data.get("datasets", {}).items():
        for ds in ds_list:
            flat_datasets.append(ds)

    # Build signals_by_id per clean_rows (run.output_rows.clean)
    signals_by_id: dict[str, dict] = {}
    for source, ds_list in data.get("datasets", {}).items():
        for ds in ds_list:
            slug = ds.get("slug", "")
            clean_rows = ds.get("clean_rows")
            if clean_rows is not None:
                signals_by_id[slug] = {"output_rows": {"clean": clean_rows}}

    _REGISTRY_CACHE = {
        "datasets": flat_datasets,
        "signals_by_id": signals_by_id,
        "analyses_by_dataset": data.get("analyses_by_dataset") or {},
        # Navigazione per repo/dominio: esposta per i progetti (`_projects.py`).
        # Additiva: i consumer del solo catalogo non cambiano.
        "repos": data.get("repos") or {},
        "by_repo": data.get("by_repo") or {},
        "domains": data.get("domains") or [],
        "analyses": data.get("analyses") or [],
        "updated_at": data.get("generated_at", ""),
    }
    return _REGISTRY_CACHE


def resolve_url_slug(di_slug: str) -> str:
    """Risolve lo slug DI (underscore) in URL slug pubblico.

    Fonte unica: ``lab_connectors.registry.to_url_slug`` (meccanico _ → -,
    con gli override editoriali). Alias mantenuto per i consumer interni.
    """
    return to_url_slug(di_slug)


def load_themes_config() -> list[dict]:
    """Legge la config editoriale dei temi (catalog/themes.json).

    Formato: {"schema_version": 1, "temi": [{slug, name, description,
    categories: [category registry ...]}]}
    """
    with open(THEMES_CONFIG_PATH, encoding="utf-8") as f:
        raw = json.load(f)
    temi = raw.get("temi")
    if isinstance(temi, list):
        return temi
    # Backward compat: se il file è un array nudo
    if isinstance(raw, list):
        return raw
    raise ValueError(f"{THEMES_CONFIG_PATH}: manca la chiave 'temi'")


def has_explorer_page(url_slug: str) -> bool:
    """True se esiste la pagina explorer src/dataset/{url_slug}.md."""
    return os.path.exists(os.path.join(PAGES_DIR, f"{url_slug}.md"))


# Cache di processo: 45 file piccoli, letti una volta per loader.
_PAGE_DESCRIPTIONS: dict[str, str] = {}


def page_description(url_slug: str) -> str:
    """`description` dal frontmatter di src/dataset/<url_slug>.md (o "").

    ACB non manda `description` per 216 dataset su 556 (39%): la pagina però
    ce l'ha, ed è il testo che l'editor ha già scritto. Senza fallback, 23
    superfici su 46 restavano senza testo in home e nelle pagine tema.
    """
    if url_slug in _PAGE_DESCRIPTIONS:
        return _PAGE_DESCRIPTIONS[url_slug]
    text = ""
    try:
        with open(os.path.join(PAGES_DIR, f"{url_slug}.md"), encoding="utf-8") as handle:
            text = handle.read()
    except OSError:
        pass
    match = _CARD_DESCRIPTION.search(text) if text else None
    description = match.group(1).strip() if match else ""
    if len(description) >= 2 and description[0] == description[-1] and description[0] in ("'", '"'):
        description = description[1:-1]
    _PAGE_DESCRIPTIONS[url_slug] = description
    return description


def card_files(cards_dir: str | Path) -> list[Path]:
    """Schede in ``catalog/cards/<registry_source>/<url_slug>.yml`` (DE#390).

    Unica lettura della cartella, per catalogo, produttore e manifest. Cerca a
    ogni livello: un file fuori posto (direttamente in ``catalog/cards/`` o più
    in basso) o uno ``url_slug`` ripetuto è un errore, mai una scheda ignorata.
    ``.yml`` e ``.yaml`` valgono uguale; il confronto degli slug ignora le
    maiuscole, perché su Windows e macOS due nomi così sono lo stesso file. Che
    la cartella sia il ``registry_source`` corrente lo verifica
    ``build_cards.py``, che ha il catalogo ACB.

    Ordine per nome file: non dipende dalla cartella.
    """
    root = Path(cards_dir)
    files = sorted(
        (path for path in root.rglob("*") if path.suffix.lower() in (".yml", ".yaml") and path.is_file()),
        key=lambda path: (path.name, path.as_posix()),
    )
    errors: list[str] = []
    seen: dict[str, str] = {}
    for path in files:
        rel = path.relative_to(root).as_posix()
        if rel.count("/") != 1:
            errors.append(f"{rel}: atteso <registry_source>/{path.name}")
        slug = path.stem.lower()
        if slug in seen:
            errors.append(f"{rel}: url_slug già usato da {seen[slug]}")
        seen.setdefault(slug, rel)
    if errors:
        raise ValueError("catalog/cards: " + "; ".join(errors))
    return files


def local_cards() -> dict[str, dict[str, str]]:
    """Schede editoriali (``card_files``): slug DI → {title, description}.

    Una scheda è una superficie pubblica esplicita: il dataset va contato come
    pubblicato (come per una pagina curata), e il ``title`` editoriale è il
    nome pubblico (catalogo, temi, home), non lo slug del registry.
    """
    cards: dict[str, dict[str, str]] = {}
    for path in card_files(CARDS_DIR):
        name = path.name
        text = path.read_text(encoding="utf-8")
        slug_match = _CARD_SLUG.search(text)
        if not slug_match:
            continue
        # Testi con YAML vero, come build_cards.py e build_editorial_manifest.py
        # (L3-F08): apostrofi raddoppiati, escape tra virgolette e scalari
        # multilinea danno lo stesso valore nel catalogo e nel manifest.
        try:
            spec = yaml.safe_load(text)
        except yaml.YAMLError as exc:
            raise ValueError(f"{name}: YAML non valido ({exc})") from exc
        if not isinstance(spec, dict):
            raise ValueError(f"{name}: la scheda non è una mappa")
        card = {"title": _card_text(spec.get("title")), "description": _card_text(spec.get("description"))}
        card.update(en_fields(spec, CARD_EN_FIELDS, name))
        cards[slug_match.group(1)] = card
    return cards


def _card_text(value) -> str:
    """Testo di una scheda: stringa senza spazi ai bordi, vuota se assente."""
    return "" if value is None else str(value).strip()


def local_card_slugs() -> set[str]:
    """Slug DI con una scheda (compat: usa ``local_cards``)."""
    return set(local_cards())


YEAR_MIN = 1900
YEAR_MAX = 2100


def partition_years(partitions: dict | None) -> list[int]:
    """Chiavi di partizione che sono anni plausibili.

    Alcuni dataset sono partizionati per legislatura (``camera_relatori``:
    16-19), non per anno. Una chiave fuori da ``YEAR_MIN..YEAR_MAX`` non è un
    anno e non va esposta come tale.
    """
    return sorted(
        int(key)
        for key in (partitions or {})
        if str(key).isdigit() and YEAR_MIN <= int(key) <= YEAR_MAX
    )


def _published_years(ds: dict) -> list[int]:
    """Anni effettivamente pubblicati di un dataset.

    - multi-file con partizioni-anno: chiavi di ``partitions``.
    - single-file o partizioni non-anno: ``period`` (copertura dichiarata).
    """
    location = ds.get("location") or {}
    if location.get("multi_file") is not False:
        years = partition_years(ds.get("partitions"))
        if years:
            return years
    period = ds.get("period") or {}
    start, end = period.get("start"), period.get("end")
    if isinstance(start, int) and isinstance(end, int) and start <= end:
        return list(range(start, end + 1))
    return []


def build_catalog(registry: dict | None = None) -> dict:
    """Costruisce il catalogo explorer (output di catalog.json.py).

    Ogni entry espone slug DI + url_slug DE (to_url_slug), stato,
    periodo, metadati editoriali (category, tags), il repo di provenienza
    (registry_source), il location GCS e le colonne (con role/semantic_type)
    per il rendering data-driven delle pagine.
    Consumato da index, temi page e generate-config (sidebar).
    """
    if registry is None:
        registry = load_registry()

    signals = registry.get("signals_by_id", {})
    cards = local_cards()
    theme_by_category = {
        category: (theme.get("slug", ""), theme.get("name", ""))
        for theme in load_themes_config()
        for category in theme.get("categories", [])
    }
    # Nome inglese del tema, se scritto in themes.json (U-05): chiave additiva.
    theme_name_en = {
        theme.get("slug", ""): theme["name_en"]
        for theme in load_themes_config()
        if en_fields(theme, ("name",), f"themes.json, tema {theme.get('slug', '')}")
    }

    datasets = []
    for ds in registry.get("datasets", []):
        period = ds.get("period") or {}
        slug = ds["slug"]
        url_slug = resolve_url_slug(slug)
        run = signals.get(slug, {})
        clean_rows = run.get("output_rows", {}).get("clean")
        has_page = has_explorer_page(url_slug)
        has_card = slug in cards
        # Pubblicato se il dataset ha una superficie pubblica in DE: pagina
        # curata (src/dataset/) o scheda (catalog/cards/). Fonte locale e
        # autorevole (DE#338): il `published` di ACB è derivato dallo stesso
        # manifest editoriale DE e non viene riletto, così non c'è il giro
        # DE → ACB → DE. `stage` e `analyses_by_dataset` non incidono, e un
        # valore ACB mancante o discordante non cambia il risultato.
        # Invariante: published ⇔ page_url non nullo.
        published = has_page or has_card
        theme_slug, theme_name = theme_by_category.get(ds.get("category", ""), ("", ""))
        card = cards.get(slug) or {}
        # Traduzioni inglesi (U-05): solo se esistono, così il catalogo
        # italiano resta identico byte per byte quando non ce ne sono.
        translations = {}
        if card.get("title_en"):
            translations["name_en"] = card["title_en"]
        if card.get("description_en"):
            translations["description_en"] = card["description_en"][:150]
        if theme_slug in theme_name_en:
            translations["theme_name_en"] = theme_name_en[theme_slug]
        datasets.append({
            "slug": slug,
            "url_slug": url_slug,
            "name": card.get("title") or ds.get("name", ""),
            # Priorità: scheda (editoriale) → ACB → frontmatter della pagina.
            "description": (
                card.get("description")
                or ds.get("description", "")
                or page_description(url_slug)
            )[:150],
            "stage": ds.get("stage", ""),
            "published": published,
            "has_page": has_page,
            "has_card": has_card,
            # Supersficie pubblica del dataset: pagina curata o scheda.
            "page_url": (
                f"/dataset/{url_slug}" if has_page else f"/schede/{url_slug}" if has_card else None
            ),
            "theme": theme_slug,
            "theme_name": theme_name,
            **translations,
            "years": f"{period.get('start', '?')}–{period.get('end', '?')}" if period else "?",
            "period": {"start": period.get("start"), "end": period.get("end")},
            "source": ds.get("source", ""),
            "source_id": ds.get("source_id", ""),
            "category": ds.get("category", ""),
            "tags": ds.get("tags", []),
            "registry_source": ds.get("registry_source", ""),
            "clean_rows": clean_rows,
            "mart_refs": ds.get("mart_refs", []),
            "location": ds.get("location", {}),
            # Additivo: gli anni realmente pubblicati, distinti dal `period`
            # dichiarato. L'audit li usa per accorgersi di un period fermo.
            "published_years": _published_years(ds),
            "columns": [
                {
                    "name": c.get("name"),
                    "type": c.get("type"),
                    "role": c.get("role", ""),
                    "semantic_type": c.get("semantic_type", ""),
                    "description": c.get("description", ""),
                }
                for c in ds.get("columns", [])
            ],
        })
    published = sum(1 for d in datasets if d["published"])
    return {
        "updated_at": registry.get("updated_at", ""),
        "total": len(datasets),
        "published": published,
        "incubating": len(datasets) - published,
        "total_clean_rows": sum(d["clean_rows"] or 0 for d in datasets),
        "datasets": datasets,
    }


def build_themes(registry: dict | None = None, page_exists=None) -> list[dict]:
    """Deriva i temi dal registry usando la config editoriale.

    Un dataset entra in un tema se ha una **superficie pubblica** (pagina
    explorer o scheda `catalog/cards/`) E la sua `category` è mappata in
    catalog/themes.json. Lo stage registry è irrilevante: la superficie è
    l'intento editoriale di esposizione.

    I dataset senza pagina non entrano nei temi: finiscono in "Altri dataset"
    (sidebar) o semplicemente non vengono linkati dalle pagine tema.

    page_exists: callable url_slug → bool (default: has_explorer_page),
    iniettabile nei test.
    """
    if registry is None:
        registry = load_registry()
    if page_exists is None:
        page_exists = has_explorer_page
    cards = local_cards()

    # category → url_slug (dataset con pagina o scheda)
    by_category: dict[str, list[str]] = {}
    for ds in registry.get("datasets", []):
        category = ds.get("category")
        if not category:
            continue
        url_slug = resolve_url_slug(ds["slug"])
        if not (page_exists(url_slug) or ds["slug"] in cards):
            continue
        by_category.setdefault(category, []).append(url_slug)

    themes = []
    for theme in load_themes_config():
        datasets: list[str] = []
        seen: set[str] = set()
        for category in theme.get("categories", []):
            for url_slug in by_category.get(category, []):
                if url_slug not in seen:
                    seen.add(url_slug)
                    datasets.append(url_slug)
        themes.append({
            "slug": theme["slug"],
            "name": theme["name"],
            "icon": theme.get("icon", ""),
            "description": theme.get("description", ""),
            # Testo di apertura della pagina /temi/<slug> (editoriale, in themes.json).
            "intro": theme.get("intro", ""),
            # Traduzioni inglesi opzionali (U-05): presenti solo se scritte.
            **en_fields(theme, THEME_EN_FIELDS, f"themes.json, tema {theme['slug']}"),
            "datasets": datasets,
        })
    return themes


def theme_for_category(category: str) -> str | None:
    """Risolve la categoria registry → slug tema (o None se non mappata)."""
    for theme in load_themes_config():
        if category in theme.get("categories", []):
            return theme["slug"]
    return None
