#!/usr/bin/env python3
"""Richieste di copertura editoriale da ``catalog.json`` (#372, v1 solo dry-run).

Confronta il catalogo corrente (``src/data/catalog.json.py`` → ``build_catalog``)
con una baseline congelata (``docs/editorial-coverage-baseline.json``), separa i
dataset nuovi dal backlog storico e, per quelli pubblicati senza pagina,
prepara al massimo ``CAP`` richieste ``follow-up: pagina e tema per <slug>``,
deduplicate contro tutte le issue del repository, aperte e chiuse.
Contratto operativo: ``docs/editorial-coverage.md``.

Fasi separate, solo l'ultima può scrivere su GitHub:

    fetch-issues     lista completa delle issue (API REST paginata, sola lettura)
    detect           catalogo + baseline → findings.json        (senza rete)
    plan             findings + issue    → plan.json + riepilogo (senza rete)
    publish          plan → issue, SOLO con --apply; senza, elenca e basta
    check            esce con 1 se il piano non è utilizzabile (job rosso)
    freeze-baseline  congela la baseline dal catalogo corrente (una tantum, via PR)

Nessuna memoria tra le run: lo stato precedente non esiste, l'unica traccia
sono le issue (deduplica). Ogni input mancante, non valido od obsoleto porta il
piano in stato ``blocked``, senza voci pubblicabili.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Iterable

# ── Costanti del contratto (v1) ──────────────────────────────────────────────

#: Tetto vincolante di issue per run nella v1 (F05). La configurazione può solo
#: abbassarlo (``--cap``), mai alzarlo.
CAP = 5
#: Guardia euristica di completezza (F10): catalogo ≥ 95% della baseline.
COMPLETENESS_MIN = 0.95
#: Età massima dell'indice ACB, provvisoria e conservativa nel dry-run (F09).
FRESHNESS_MAX = timedelta(hours=48)
#: Limite di ``include_slugs`` per run.
INCLUDE_MAX = 5
#: Pagine massime nella lettura delle issue: oltre, la lista è incompleta.
MAX_PAGES = 100

BASELINE_SCHEMA_VERSION = 1
FINDINGS_SCHEMA_VERSION = 1
PLAN_SCHEMA_VERSION = 1

LABEL = "curation"
TITLE_PREFIX = "follow-up: pagina e tema per "
#: Pattern con cui ACB marca le issue automatiche come non azionabili
#: (agent-context-builder/src/agent_context_builder/github.py:17). I titoli
#: generati devono corrispondere: ACB non va modificato.
ACB_AUTOMATED = re.compile(r"^follow-up:.*pagina e tema per", re.IGNORECASE)

MARKER_FMT = "<!-- dcl:editorial-coverage v=1 slug={slug} kind={kind} -->"
MARKER_RE = re.compile(r"<!-- dcl:editorial-coverage v=1 slug=([A-Za-z0-9_\-]+) kind=([AB]) -->")
HIST_TITLE_RE = re.compile(r"^follow-up:\s*pagina e tema per\s+(.+?)\s*$", re.IGNORECASE)
AGGREGATE_RE = re.compile(r"^\d+\s+nuovi\s+dataset$", re.IGNORECASE)
#: Checklist delle issue aggregate storiche, selezionate e non (F07).
CHECKLIST_RE = re.compile(r"^\s*[-*] \[[ xX]\] `?([A-Za-z0-9_\-]+)`?\s*:", re.MULTILINE)
SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9_]*$")
URL_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*$")

# Solo i pubblicati senza pagina generano richieste automatiche. La classe A
# (nuovi non ancora pubblicati) resta nel riepilogo: quando il dataset viene
# pubblicato senza pagina passa in B. `include_slugs` può sollevarla a mano.
CANDIDATE_CLASSES = ("B",)
# Tipi ammessi nelle voci del piano: più ampi della selezione automatica, perché
# `include_slugs` può produrre voci di tipo A. Una voce A automatica è un errore.
PLAN_KINDS = ("A", "B")
# Ordine di valutazione delle classi (F06): la prima che vale vince.
CLASS_ORDER = ("E", "D", "covered", "B", "A", "new_not_candidate", "C")

REQUIRED_FIELDS: dict[str, type | tuple[type, ...]] = {
    "slug": str,
    "url_slug": str,
    "name": str,
    "category": str,
    "registry_source": str,
    "published": bool,
    "has_page": bool,
    "has_card": bool,
    "page_url": (str, type(None)),
}
BASELINE_FIELDS = ("slug", "url_slug", "registry_source", "published", "has_page", "has_card")
#: Campi testuali che non possono essere vuoti (F13).
NONEMPTY_FIELDS = ("slug", "url_slug", "name", "category", "registry_source")
#: Campi facoltativi usati nel template: se presenti, testo o null.
OPTIONAL_TEXT_FIELDS = ("source", "source_id", "theme_name", "years")
SHA_RE = re.compile(r"^[0-9a-f]{40}$")


class InputError(Exception):
    """Input non utilizzabile: il chiamante lo traduce in stato ``blocked``."""


def dump_json(data: Any) -> str:
    """JSON deterministico: chiavi ordinate, UTF-8, newline finale."""
    return json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n"


def dump_baseline(baseline: dict) -> str:
    """Baseline versionabile: un dataset per riga, diff leggibili nelle PR."""
    head = {k: v for k, v in baseline.items() if k != "datasets"}
    lines = ["{"]
    for key in sorted(head):
        lines.append(f"  {json.dumps(key)}: {json.dumps(head[key], ensure_ascii=False)},")
    lines.append('  "datasets": [')
    rows = [json.dumps(d, ensure_ascii=False, sort_keys=True) for d in baseline["datasets"]]
    lines += [f"    {row}," for row in rows[:-1]] + [f"    {rows[-1]}"] if rows else []
    lines += ["  ]", "}"]
    return "\n".join(lines) + "\n"


def read_json(path: str | Path) -> Any:
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise InputError(f"file mancante: {path}") from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise InputError(f"JSON non valido in {path}: {exc}") from exc


def write_text(path: str | Path, text: str) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")


def parse_utc(value: Any) -> datetime:
    """ISO 8601; senza fuso è UTC (``generated_at`` di ACB, verificato il 15/12)."""
    if not isinstance(value, str) or not value.strip():
        raise InputError("timestamp assente")
    text = value.strip().replace("Z", "+00:00")
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError as exc:
        raise InputError(f"timestamp non leggibile: {value!r}") from exc
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.astimezone(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def normalize(token: str) -> str:
    """Forma di confronto lasca: SOLO per scoprire collisioni, mai per risolvere."""
    return token.strip().lower().replace("-", "_")


# ── Validazione degli input (F04) ────────────────────────────────────────────


def validate_catalog(catalog: Any) -> list[str]:
    """Schema, coerenza di ``page_url`` e unicità. Lista vuota = valido."""
    if not isinstance(catalog, dict) or not isinstance(catalog.get("datasets"), list):
        return ["catalogo: manca la lista `datasets`"]
    errors: list[str] = []
    if not catalog["datasets"]:
        errors.append("catalogo: nessun dataset")
    if not isinstance(catalog.get("updated_at"), str):
        errors.append("catalogo: `updated_at` assente o non testuale")
    slugs: Counter[str] = Counter()
    urls: Counter[str] = Counter()
    for index, entry in enumerate(catalog["datasets"]):
        where = f"catalogo[{index}]"
        if not isinstance(entry, dict):
            errors.append(f"{where}: voce non è un oggetto")
            continue
        for key, kind in REQUIRED_FIELDS.items():
            if key not in entry:
                errors.append(f"{where}: manca `{key}`")
            elif not isinstance(entry[key], kind) or (kind is not bool and isinstance(entry[key], bool)):
                errors.append(f"{where}: `{key}` di tipo {type(entry[key]).__name__}")
            elif key in NONEMPTY_FIELDS and not entry[key].strip():
                errors.append(f"{where}: `{key}` vuoto")
        for key in OPTIONAL_TEXT_FIELDS:
            if key in entry and entry[key] is not None and not isinstance(entry[key], str):
                errors.append(f"{where}: `{key}` di tipo {type(entry[key]).__name__}")
        slug, url_slug = entry.get("slug"), entry.get("url_slug")
        if isinstance(slug, str):
            where = f"catalogo[{slug}]"
            if not SLUG_RE.match(slug):
                errors.append(f"{where}: slug non canonico")
            slugs[slug] += 1
        if isinstance(url_slug, str):
            if not URL_SLUG_RE.match(url_slug):
                errors.append(f"{where}: url_slug non valido ({url_slug!r})")
            urls[url_slug] += 1
        if all(isinstance(entry.get(k), bool) for k in ("has_page", "has_card")) and isinstance(url_slug, str):
            if entry["has_page"]:
                expected = f"/dataset/{url_slug}"
            elif entry["has_card"]:
                expected = f"/schede/{url_slug}"
            else:
                expected = None
            if entry.get("page_url") != expected:
                errors.append(f"{where}: page_url {entry.get('page_url')!r} incoerente (atteso {expected!r})")
    errors += [f"catalogo: slug duplicato `{s}`" for s, n in sorted(slugs.items()) if n > 1]
    errors += [f"catalogo: url_slug duplicato `{u}`" for u, n in sorted(urls.items()) if n > 1]
    return errors


def validate_baseline(baseline: Any) -> list[str]:
    if not isinstance(baseline, dict):
        return ["baseline: non è un oggetto"]
    errors: list[str] = []
    if baseline.get("schema_version") != BASELINE_SCHEMA_VERSION:
        errors.append(f"baseline: schema_version {baseline.get('schema_version')!r} non supportato")
    for key in ("frozen_at", "acb_updated_at", "acb_context_sha", "source_commit"):
        if not isinstance(baseline.get(key), str) or not baseline[key]:
            errors.append(f"baseline: manca `{key}`")
    for key in ("frozen_at", "acb_updated_at"):
        if isinstance(baseline.get(key), str) and baseline[key]:
            try:
                parse_utc(baseline[key])
            except InputError as exc:
                errors.append(f"baseline: `{key}` {exc}")
    for key in ("acb_context_sha", "source_commit"):
        if isinstance(baseline.get(key), str) and baseline[key] and not SHA_RE.match(baseline[key]):
            errors.append(f"baseline: `{key}` non è uno SHA completo")
    datasets = baseline.get("datasets")
    if not isinstance(datasets, list) or not datasets:
        return errors + ["baseline: manca la lista `datasets`"]
    previous = ""
    urls: Counter[str] = Counter()
    for index, entry in enumerate(datasets):
        if not isinstance(entry, dict) or set(entry) != set(BASELINE_FIELDS):
            errors.append(f"baseline[{index}]: campi diversi da {list(BASELINE_FIELDS)}")
            continue
        if not all(isinstance(entry[k], bool) for k in ("published", "has_page", "has_card")):
            errors.append(f"baseline[{index}]: stato non booleano")
        if not isinstance(entry["url_slug"], str) or not URL_SLUG_RE.match(entry["url_slug"]):
            errors.append(f"baseline[{index}]: url_slug non valido")
            continue
        if not isinstance(entry["registry_source"], str) or not entry["registry_source"].strip():
            errors.append(f"baseline[{index}]: registry_source vuoto o non testuale")
        slug = entry["slug"]
        if not isinstance(slug, str) or not SLUG_RE.match(slug):
            errors.append(f"baseline[{index}]: slug non canonico")
            continue
        if slug <= previous:
            errors.append(f"baseline: `{slug}` fuori ordine o duplicato")
        previous = slug
        urls[entry["url_slug"]] += 1
    errors += [f"baseline: url_slug duplicato `{u}`" for u, n in sorted(urls.items()) if n > 1]
    return errors


# ── Identità dei dataset (F02) ───────────────────────────────────────────────


def build_aliases(catalog: dict, baseline: dict) -> tuple[dict[str, str], list[str]]:
    """Alias verificati → slug canonico: slug e url_slug di catalogo e baseline.

    Si considerano TUTTE le voci di entrambi (F11): se uno slug presente in
    catalogo e baseline ha cambiato ``url_slug``, il vecchio e il nuovo sono
    entrambi alias suoi. Un alias che punta a due slug canonici (per esempio un
    vecchio ``url_slug`` riassegnato a un altro dataset) è una collisione: fail
    closed.
    """
    targets: dict[str, set[str]] = {}
    entries = list(catalog["datasets"]) + list(baseline["datasets"])
    for entry in entries:
        for alias in (entry["slug"], entry["url_slug"]):
            targets.setdefault(alias.lower(), set()).add(entry["slug"])
    aliases: dict[str, str] = {}
    errors: list[str] = []
    for alias, slugs in sorted(targets.items()):
        if len(slugs) > 1:
            errors.append(f"alias `{alias}` ambiguo: {', '.join(sorted(slugs))}")
        else:
            aliases[alias] = next(iter(slugs))
    return aliases, errors


# ── Rilevamento (F01, F06) ───────────────────────────────────────────────────


def classify(current: dict | None, base: dict | None) -> str:
    """Una sola classe per slug, nell'ordine di ``CLASS_ORDER`` (F06)."""
    if current is None:
        return "E"  # solo nella baseline
    if base is not None and base["has_page"] and not current["has_page"]:
        return "D"  # regressione: prevale su B
    if current["has_page"]:
        return "covered"
    if current["published"]:
        was_same = base is not None and base["published"] and not base["has_page"]
        if not was_same:
            return "B"
    if base is None:
        return "new_not_candidate" if current["has_card"] else "A"
    return "C"


def repo_deltas(catalog: dict, baseline: dict) -> list[dict]:
    """Variazione del numero di dataset per repository (F10)."""
    now = Counter(d["registry_source"] for d in catalog["datasets"])
    then = Counter(d["registry_source"] for d in baseline["datasets"])
    return [
        {"registry_source": repo, "baseline": then[repo], "current": now[repo], "delta": now[repo] - then[repo]}
        for repo in sorted(set(now) | set(then))
        if now[repo] != then[repo]
    ]


def _detect(
    catalog: Any,
    baseline: Any,
    *,
    now: datetime,
    acb_sha_before: str,
    acb_sha_after: str,
    source_commit: str = "",
) -> dict:
    """catalogo + baseline → findings. Mai eccezioni: gli errori vanno in ``errors``."""
    errors = validate_catalog(catalog) + validate_baseline(baseline)
    findings: dict[str, Any] = {
        "schema_version": FINDINGS_SCHEMA_VERSION,
        "status": "blocked",
        "errors": errors,
        "now": iso(now),
        "source_commit": source_commit,
        "acb": {"context_sha": acb_sha_after or acb_sha_before, "updated_at": None},
    }
    if not acb_sha_before or not acb_sha_after:
        errors.append("SHA del branch `context` di ACB assente")
    elif acb_sha_before != acb_sha_after:
        errors.append(f"indice ACB cambiato durante la run ({acb_sha_before[:7]} → {acb_sha_after[:7]})")
    if errors:
        return findings

    try:
        updated = parse_utc(catalog.get("updated_at"))
    except InputError as exc:
        errors.append(f"freschezza dell'indice ACB: {exc}")
        return findings
    findings["acb"]["updated_at"] = iso(updated)
    age = now - updated
    if age > FRESHNESS_MAX:
        errors.append(f"indice ACB vecchio di {age} (massimo {FRESHNESS_MAX})")
    if age < -timedelta(minutes=5):
        errors.append("indice ACB generato nel futuro rispetto alla run")

    current = {d["slug"]: d for d in catalog["datasets"]}
    base = {d["slug"]: d for d in baseline["datasets"]}
    ratio = len(current) / len(base)
    if ratio < COMPLETENESS_MIN:
        errors.append(
            f"catalogo incompleto: {len(current)} dataset contro {len(base)} della baseline "
            f"({ratio:.1%} < {COMPLETENESS_MIN:.0%}, guardia euristica)"
        )

    aliases, alias_errors = build_aliases(catalog, baseline)
    errors += alias_errors

    classes: dict[str, list[str]] = {name: [] for name in CLASS_ORDER}
    for slug in sorted(set(current) | set(base)):
        classes[classify(current.get(slug), base.get(slug))].append(slug)

    findings.update(
        {
            "baseline": {"frozen_at": baseline["frozen_at"], "size": len(base)},
            "totals": {
                "catalog": len(current),
                "published": sum(1 for d in current.values() if d["published"]),
                "with_page": sum(1 for d in current.values() if d["has_page"]),
                "card_only": sum(1 for d in current.values() if d["has_card"] and not d["has_page"]),
            },
            "classes": classes,
            "missing_from_catalog": classes["E"],
            "repo_deltas": repo_deltas(catalog, baseline),
            "aliases": aliases,
            "datasets": {
                slug: {k: current[slug].get(k) for k in (
                    "slug", "url_slug", "name", "source", "source_id", "registry_source",
                    "category", "theme_name", "years", "published", "has_page", "has_card", "page_url",
                )}
                for slug in sorted(current)
            },
        }
    )
    if not errors:
        findings["status"] = "ok"
    return findings


def detect(catalog: Any, baseline: Any, **kwargs: Any) -> dict:
    """Come ``_detect``, ma un input malformato produce ``blocked``, mai un'eccezione (F13)."""
    try:
        return _detect(catalog, baseline, **kwargs)
    except (KeyError, TypeError, AttributeError, ValueError, InputError) as exc:
        now = kwargs.get("now")
        return {
            "schema_version": FINDINGS_SCHEMA_VERSION,
            "status": "blocked",
            "errors": [f"input malformato: {type(exc).__name__}: {exc}"],
            "now": iso(now) if isinstance(now, datetime) else "",
            "source_commit": str(kwargs.get("source_commit", "")),
            "acb": {"context_sha": "", "updated_at": None},
        }


def freeze_baseline(catalog: Any, *, now: datetime, acb_sha: str, source_commit: str) -> dict:
    errors = validate_catalog(catalog)
    if not SHA_RE.match(acb_sha or ""):
        errors.append("SHA del branch `context` di ACB assente o non completo")
    if not SHA_RE.match(source_commit or ""):
        errors.append("source_commit assente o non completo")
    if errors:
        raise InputError("; ".join(errors))
    updated = parse_utc(catalog.get("updated_at"))
    return {
        "schema_version": BASELINE_SCHEMA_VERSION,
        "frozen_at": iso(now),
        "acb_updated_at": iso(updated),
        "acb_context_sha": acb_sha,
        "source_commit": source_commit,
        "datasets": [
            {k: d[k] for k in BASELINE_FIELDS}
            for d in sorted(catalog["datasets"], key=lambda d: d["slug"])
        ],
    }


# ── Issue esistenti e deduplica ──────────────────────────────────────────────


def issue_refs(issue: dict) -> list[tuple[str, str]]:
    """Riferimenti a dataset di una issue: (riferimento, via)."""
    refs: list[tuple[str, str]] = []
    body = issue.get("body") or ""
    for match in MARKER_RE.finditer(body):
        refs.append((match.group(1), "marcatore"))
    title_match = HIST_TITLE_RE.match(issue.get("title") or "")
    if title_match:
        token = title_match.group(1)
        if AGGREGATE_RE.match(token):
            refs += [(ref, "checklist") for ref in CHECKLIST_RE.findall(body)]
        else:
            refs.append((token.strip("`"), "titolo"))
    return refs


def index_issues(issues: list[dict], aliases: dict[str, str]) -> tuple[dict[str, list[dict]], list[dict]]:
    """slug canonico → issue che lo citano; più i riferimenti non risolti."""
    covered: dict[str, list[dict]] = {}
    unresolved: list[dict] = []
    for issue in sorted(issues, key=lambda i: i["number"]):
        for ref, via in issue_refs(issue):
            slug = aliases.get(ref.lower())
            record = {
                "number": issue["number"],
                "state": issue.get("state"),
                "state_reason": issue.get("state_reason"),
                "via": via,
            }
            if slug is None:
                unresolved.append({"ref": ref, **record})
            elif record not in covered.setdefault(slug, []):
                covered[slug].append(record)
    return covered, unresolved


def validate_issues_doc(doc: Any) -> list[str]:
    if not isinstance(doc, dict) or not isinstance(doc.get("issues"), list):
        return ["issue: manca la lista `issues`"]
    if doc.get("complete") is not True:
        return ["issue: lettura incompleta (paginazione non verificata)"]
    errors = []
    for index, issue in enumerate(doc["issues"]):
        if not isinstance(issue, dict):
            errors.append(f"issue[{index}]: non è un oggetto")
        elif not isinstance(issue.get("number"), int) or isinstance(issue.get("number"), bool) or issue["number"] <= 0:
            errors.append(f"issue[{index}]: numero non valido")
        elif not isinstance(issue.get("title"), str):
            errors.append(f"issue #{issue['number']}: titolo non testuale")
        elif not isinstance(issue.get("body"), (str, type(None))):
            errors.append(f"issue #{issue['number']}: body non testuale")
        elif issue.get("state") not in ("open", "closed"):
            errors.append(f"issue #{issue['number']}: stato {issue.get('state')!r} non valido")
        elif not isinstance(issue.get("state_reason"), (str, type(None))):
            errors.append(f"issue #{issue['number']}: state_reason non testuale")
        if len(errors) >= 5:
            break
    return errors


# ── Piano (F05) ──────────────────────────────────────────────────────────────


def kind_of(dataset: dict) -> str:
    return "B" if dataset["published"] or dataset["has_card"] else "A"


def render_issue(slug: str, kind: str, origin: str, findings: dict, context: dict) -> tuple[str, str]:
    """Titolo e body della richiesta (template della #372)."""
    d = findings["datasets"][slug]
    case = (
        "B: pubblicato con sola scheda, senza pagina curata"
        if kind == "B"
        else "A: dataset in catalogo non ancora pubblicato, senza pagina né scheda"
    )
    if origin == "include":
        case += " (sollevato a mano con `include_slugs`)"
    theme = d.get("theme_name") or "nessun tema mappato"
    lines = [
        MARKER_FMT.format(slug=slug, kind=kind),
        f"## Copertura editoriale: {d.get('name') or slug} (`{slug}`)",
        "",
        f"**Caso**: {case}",
        "",
        "| Campo | Valore |",
        "|---|---|",
        f"| Slug / url_slug | `{slug}` / `{d['url_slug']}` |",
        f"| Fonte | {d.get('source') or '—'} (`{d.get('source_id') or '—'}`) |",
        f"| Repository | `{d.get('registry_source') or '—'}` |",
        f"| Categoria → tema | `{d.get('category') or '—'}` → {theme} |",
        f"| Periodo | {d.get('years') or '—'} |",
        "| Stato in catalog.json | "
        f"published={str(d['published']).lower()}, has_page={str(d['has_page']).lower()}, "
        f"has_card={str(d['has_card']).lower()}, page_url={d.get('page_url') or 'null'} |",
        "",
        "### Da fare",
        "",
        f"- [ ] Scegliere la superficie: pagina curata (`src/dataset/{d['url_slug']}.md`, "
        "`docs/TEMPLATE-dataset-page.md`, `docs/dataset-page-standard.md`) o scheda "
        f"(`catalog/cards/{d.get('registry_source') or '<registry_source>'}/{d['url_slug']}.yml`, `docs/dataset-card.md`)",
        f"- [ ] Se manca il tema: mappare la categoria `{d.get('category') or '—'}` in `catalog/themes.json`",
        "- [ ] Verificare con `docs/explorer-ready-checklist.md`",
        "",
        "Se il dataset non va coperto, chiudere come «not planned» indicando il motivo: "
        "la richiesta non verrà riproposta.",
        "",
        "### Tracciabilità",
        "",
        f"- Rilevato il {findings['now'][:10]} dalla run {context.get('run_url') or '(locale)'}",
        f"- Catalogo: indice ACB generato {findings['acb']['updated_at']} "
        f"(`context`@{(findings['acb']['context_sha'] or '')[:7]}), "
        f"data-explorer@{(findings.get('source_commit') or '')[:7] or '(locale)'}",
        f"- Baseline: `docs/editorial-coverage-baseline.json` (frozen_at {findings['baseline']['frozen_at']})",
    ]
    return f"{TITLE_PREFIX}{slug}", "\n".join(lines) + "\n"


def parse_include(value: str | Iterable[str] | None) -> list[str]:
    if value is None:
        return []
    items = value.split(",") if isinstance(value, str) else list(value)
    return [item.strip() for item in items if item.strip()]


def _plan(
    findings: Any,
    issues_doc: Any,
    *,
    include_slugs: str | Iterable[str] | None = None,
    cap: int = CAP,
    context: dict | None = None,
) -> dict:
    """findings + issue → piano deterministico; ``blocked`` senza voci se qualcosa non torna."""
    context = context or {}
    result: dict[str, Any] = {
        "schema_version": PLAN_SCHEMA_VERSION,
        "status": "blocked",
        "errors": [],
        "cap": min(cap, CAP),
        "items": [],
        "deferred": [],
        "already_requested": [],
        "closed_not_covered": [],
        "unresolved_refs": [],
        "warnings": {},
        "totals": {},
    }
    errors: list[str] = result["errors"]
    if not isinstance(cap, int) or cap < 0:
        errors.append(f"tetto non valido: {cap!r}")
    if not isinstance(findings, dict) or findings.get("schema_version") != FINDINGS_SCHEMA_VERSION:
        errors.append("findings: schema non supportato")
        return result
    if findings.get("status") != "ok":
        errors += [f"rilevamento bloccato: {e}" for e in findings.get("errors", [])] or ["rilevamento bloccato"]
        return result
    errors += validate_issues_doc(issues_doc)
    if errors:
        return result

    classes = findings["classes"]
    aliases = findings["aliases"]
    datasets = findings["datasets"]
    covered, unresolved = index_issues(issues_doc["issues"], aliases)

    wanted: dict[str, str] = {slug: "auto" for c in CANDIDATE_CLASSES for slug in classes[c]}
    includes = parse_include(include_slugs)
    if len(includes) > INCLUDE_MAX:
        errors.append(f"include_slugs: {len(includes)} slug, massimo {INCLUDE_MAX}")
    allowed_for_include = set(classes["A"]) | set(classes["B"]) | set(classes["C"]) | set(classes["new_not_candidate"])
    for ref in includes:
        slug = aliases.get(ref.lower())
        if slug is None or slug not in datasets:
            errors.append(f"include_slugs: `{ref}` non è uno slug del catalogo")
        elif slug not in allowed_for_include:
            errors.append(f"include_slugs: `{ref}` non è senza pagina (classe non ammessa)")
        else:
            wanted.setdefault(slug, "include")

    # Collisioni silenziose (F02): un riferimento storico non risolto che,
    # normalizzato, coincide con un candidato potrebbe essere lo stesso dataset.
    candidate_forms: dict[str, str] = {}
    for slug in wanted:
        for form in (slug, datasets[slug]["url_slug"]):
            candidate_forms[normalize(form)] = slug
    for ref in unresolved:
        hit = candidate_forms.get(normalize(ref["ref"]))
        if hit:
            errors.append(f"riferimento `{ref['ref']}` (#{ref['number']}) non risolto ma simile a `{hit}`: verificare l'alias")
    if errors:
        return result

    pending: list[tuple[str, str]] = []
    for slug in sorted(wanted):
        existing = covered.get(slug)
        if existing:
            result["already_requested"].append({"slug": slug, "issues": existing})
        else:
            pending.append((slug, wanted[slug]))
    for slug, records in sorted(covered.items()):
        if slug in datasets and not datasets[slug]["has_page"] and all(r["state"] == "closed" for r in records):
            result["closed_not_covered"].append({"slug": slug, "issues": [r["number"] for r in records]})

    limit = result["cap"]
    for slug, origin in pending[:limit]:
        kind = kind_of(datasets[slug])
        title, body = render_issue(slug, kind, origin, findings, context)
        result["items"].append(
            {"slug": slug, "kind": kind, "origin": origin, "title": title, "body": body, "labels": [LABEL]}
        )
    result["deferred"] = [{"slug": slug, "origin": origin} for slug, origin in pending[limit:]]
    result["unresolved_refs"] = unresolved
    # Riferimenti non risolti che somigliano a un dataset del catalogo: non
    # bloccano finché il dataset non è candidato, ma vanno verificati (F02).
    all_forms: dict[str, str] = {}
    for slug, d in datasets.items():
        all_forms[normalize(slug)] = slug
        all_forms[normalize(d["url_slug"])] = slug
    similar = sorted({(r["ref"], all_forms[normalize(r["ref"])]) for r in unresolved if normalize(r["ref"]) in all_forms})
    result["warnings"] = {
        "regressions": classes["D"],
        "missing_from_catalog": findings["missing_from_catalog"],
        "repo_deltas": findings["repo_deltas"],
        "new_unpublished": classes["A"],
        "new_not_candidate": classes["new_not_candidate"],
        "unresolved_similar": [{"ref": ref, "slug": slug} for ref, slug in similar],
    }
    result["totals"] = {
        **findings["totals"],
        **{f"class_{name}": len(slugs) for name, slugs in classes.items()},
        "historical_issues": sum(1 for i in issues_doc["issues"] if issue_refs(i)),
    }
    result["source"] = {
        "acb": findings["acb"],
        "baseline": findings["baseline"],
        "source_commit": findings.get("source_commit", ""),
        "now": findings["now"],
    }
    result["status"] = "ok"
    return result


def plan(findings: Any, issues_doc: Any, **kwargs: Any) -> dict:
    """Come ``_plan``, ma findings o issue malformati producono ``blocked`` (F13)."""
    try:
        return _plan(findings, issues_doc, **kwargs)
    except (KeyError, TypeError, AttributeError, ValueError) as exc:
        return {
            "schema_version": PLAN_SCHEMA_VERSION,
            "status": "blocked",
            "errors": [f"input malformato: {type(exc).__name__}: {exc}"],
            "cap": CAP,
            "items": [],
            "deferred": [],
            "already_requested": [],
            "closed_not_covered": [],
            "unresolved_refs": [],
            "warnings": {},
            "totals": {},
        }


def render_summary(plan_doc: dict, results: dict | None = None) -> str:
    """Riepilogo Markdown per lo step summary."""
    out = ["### Copertura editoriale (dry-run)", ""]
    if plan_doc.get("status") != "ok":
        out += ["**Piano bloccato**: nessuna voce pubblicabile.", ""]
        out += [f"- {e}" for e in plan_doc.get("errors", [])]
        return "\n".join(out) + "\n"
    t, src = plan_doc["totals"], plan_doc["source"]
    out += [
        f"- Catalogo: {t['catalog']} dataset, {t['published']} pubblicati, {t['with_page']} con pagina, "
        f"{t['card_only']} con sola scheda",
        f"- Indice ACB: generato {src['acb']['updated_at']} (`context`@{(src['acb']['context_sha'] or '')[:7]})",
        f"- Baseline: {src['baseline']['size']} dataset, congelata {src['baseline']['frozen_at']}",
        f"- Classi: A {t['class_A']}, B {t['class_B']}, C (backlog) {t['class_C']}, D {t['class_D']}, "
        f"E {t['class_E']}, coperti {t['class_covered']}",
        f"- Issue storiche riconosciute: {t['historical_issues']}",
        "",
        f"**Richieste pianificate** ({len(plan_doc['items'])}, tetto {plan_doc['cap']}):",
    ]
    out += [f"- `{i['slug']}` ({i['kind']}, {i['origin']}): {i['title']}" for i in plan_doc["items"]] or ["- nessuna"]
    if plan_doc["deferred"]:
        out += ["", f"**Rinviate alla prossima run**: {', '.join(d['slug'] for d in plan_doc['deferred'])}"]
    if plan_doc["already_requested"]:
        out += ["", "**Già richieste**: " + ", ".join(
            f"`{a['slug']}` (#{', #'.join(str(r['number']) for r in a['issues'])})" for a in plan_doc["already_requested"]
        )]
    w = plan_doc["warnings"]
    waiting = sorted(w["new_unpublished"] + w["new_not_candidate"])
    if waiting:
        by_hand = {i["slug"] for i in plan_doc["items"] + plan_doc["deferred"] if i["origin"] == "include"}
        out += ["", f"**Nuovi, non ancora pubblicati** ({len(waiting)}, nessuna richiesta automatica): "
                + ", ".join(f"`{slug}`" + (" (selezionato a mano con `include_slugs`)" if slug in by_hand else "")
                            for slug in waiting)]
    if w["regressions"]:
        out += ["", f"**Regressioni rispetto alla baseline**: {', '.join(w['regressions'])}"]
    if w["missing_from_catalog"]:
        out += ["", f"**Slug della baseline assenti dal catalogo**: {', '.join(w['missing_from_catalog'])}"]
    if w["repo_deltas"]:
        out += ["", "**Variazioni per repository**: " + ", ".join(
            f"{r['registry_source']} {r['baseline']}→{r['current']}" for r in w["repo_deltas"]
        )]
    if plan_doc["closed_not_covered"]:
        out += ["", f"Chiuse ma non coperte: {len(plan_doc['closed_not_covered'])} slug (nessuna riapertura)."]
    if w["unresolved_similar"]:
        out += ["", "**Alias storici da verificare** (non bloccano: il dataset non è candidato): " + ", ".join(
            f"`{s['ref']}`≈`{s['slug']}`" for s in w["unresolved_similar"]
        )]
    if plan_doc["unresolved_refs"]:
        out += ["", f"Riferimenti storici non risolti: {len(plan_doc['unresolved_refs'])} "
                + "(" + ", ".join(sorted({r['ref'] for r in plan_doc['unresolved_refs']})) + ")"]
    if results is not None:
        out += ["", f"Pubblicazione: **{results['mode']}**, esito `{results['status']}`."]
    return "\n".join(out) + "\n"


# ── GitHub: lettura paginata e pubblicazione (F03) ───────────────────────────


@dataclass
class Response:
    status: int
    headers: dict[str, str]
    data: Any


class AmbiguousOutcome(Exception):
    """La richiesta potrebbe essere arrivata a GitHub senza che lo sappiamo."""


API = "https://api.github.com"
API_HOST = "api.github.com"
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


class DisallowedURL(Exception):
    """Destinazione non ammessa (F12): la richiesta non parte."""


def url_problem(method: str, url: str, repo: str, repo_ids: Iterable[int] = ()) -> str:
    """Motivo per cui ``method url`` non è ammesso; stringa vuota se è ammesso.

    Solo HTTPS verso ``api.github.com`` (niente porta, credenziali o frammento)
    e solo i percorsi che lo script usa, per il repository configurato:
    lista e singola issue, label `curation`, metadati del repository; la lista
    anche nella forma ``/repositories/<id>/issues`` usata da GitHub nei link di
    paginazione, solo con l'id verificato del repository.
    """
    if not REPO_RE.match(repo or ""):
        return f"repository non valido: {repo!r}"
    try:
        parts = urllib.parse.urlsplit(url)
    except ValueError:
        return "URL non leggibile"
    if parts.scheme != "https":
        return f"schema {parts.scheme!r} non ammesso"
    if parts.netloc != API_HOST or parts.hostname != API_HOST:
        return f"host {parts.netloc!r} non ammesso"
    if parts.fragment:
        return "frammento non ammesso"
    path = parts.path
    base = f"/repos/{repo}".lower()
    listing = {f"{base}/issues"} | {f"/repositories/{rid}/issues" for rid in repo_ids}
    if method == "POST":
        allowed = path.lower() == f"{base}/issues" and not parts.query
    elif method == "GET":
        lowered = path.lower()
        allowed = (
            lowered in listing
            or (not parts.query and (
                lowered in (base, f"{base}/labels/{LABEL}")
                or re.fullmatch(re.escape(base) + r"/issues/[1-9][0-9]*", lowered) is not None
            ))
        )
    else:
        allowed = False
    return "" if allowed else f"{method} {path} non ammesso"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    """Nessun redirect seguito: un 3xx torna come risposta e conta come errore."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):  # noqa: D401, ANN001
        return None


class HttpClient:
    """Client minimo su urllib, limitato all'API GitHub del repository (F12).

    Una richiesta per chiamata, nessun retry, nessun redirect. Il token parte
    solo verso destinazioni ammesse da ``url_problem``.
    """

    def __init__(self, token: str, repo: str, timeout: float = 30.0):
        self.token = token
        self.repo = repo
        self.timeout = timeout
        self.repo_ids: set[int] = set()
        self._opener = urllib.request.build_opener(_NoRedirect())

    def allow_repository_id(self, repo_id: int) -> None:
        self.repo_ids.add(repo_id)

    def request(self, method: str, url: str, payload: Any = None) -> Response:
        problem = url_problem(method, url, self.repo, self.repo_ids)
        if problem:
            raise DisallowedURL(problem)
        data = None if payload is None else json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Accept", "application/vnd.github+json")
        req.add_header("X-GitHub-Api-Version", "2022-11-28")
        req.add_header("User-Agent", "dcl-editorial-coverage")
        if self.token:
            req.add_header("Authorization", f"Bearer {self.token}")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        try:
            with self._opener.open(req, timeout=self.timeout) as resp:
                raw = resp.read()
                status, headers = resp.status, dict(resp.headers)
        except urllib.error.HTTPError as exc:
            raw, status, headers = exc.read(), exc.code, dict(exc.headers or {})
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise AmbiguousOutcome(f"{method} {url}: {exc}") from exc
        try:
            body = json.loads(raw.decode("utf-8")) if raw else None
        except (UnicodeDecodeError, json.JSONDecodeError):
            body = None
        return Response(status, {k.lower(): v for k, v in headers.items()}, body)


LINK_NEXT_RE = re.compile(r'<([^>]+)>;\s*rel="next"')
REPOSITORIES_PATH_RE = re.compile(r"^/repositories/([0-9]+)/issues$")


def _repository_id(client: Any, repo: str) -> int | None:
    try:
        resp = client.request("GET", f"{API}/repos/{repo}")
    except (AmbiguousOutcome, DisallowedURL):
        return None
    rid = resp.data.get("id") if resp.status == 200 and isinstance(resp.data, dict) else None
    return rid if isinstance(rid, int) and not isinstance(rid, bool) else None


def fetch_issues(client: Any, repo: str) -> dict:
    """Tutte le issue (non le PR), aperte e chiuse. Incompleta → ``complete: false``.

    Ogni link ``next`` viene verificato prima di seguirlo (F12): HTTPS,
    ``api.github.com``, lista delle issue di questo repository.
    """
    url: str | None = f"{API}/repos/{repo}/issues?state=all&per_page=100&sort=created&direction=asc"
    issues: list[dict] = []
    pages = 0
    error = ""
    repo_ids: set[int] = set()
    if not REPO_RE.match(repo or ""):
        url, error = None, f"repository non valido: {repo!r}"
    while url:
        if pages >= MAX_PAGES:
            error = f"oltre {MAX_PAGES} pagine"
            break
        problem = url_problem("GET", url, repo, repo_ids)
        if problem and pages:
            match = REPOSITORIES_PATH_RE.match(urllib.parse.urlsplit(url).path)
            if match and not repo_ids:
                rid = _repository_id(client, repo)
                if rid is not None:
                    repo_ids.add(rid)
                    if hasattr(client, "allow_repository_id"):
                        client.allow_repository_id(rid)
                problem = url_problem("GET", url, repo, repo_ids)
        if problem:
            error = f"link di paginazione non ammesso: {problem}"
            break
        try:
            resp = client.request("GET", url)
        except (AmbiguousOutcome, DisallowedURL) as exc:
            error = str(exc)
            break
        pages += 1
        if resp.status != 200 or not isinstance(resp.data, list):
            error = f"pagina {pages}: HTTP {resp.status}"
            break
        for item in resp.data:
            if not isinstance(item, dict) or "pull_request" in item:
                continue
            number = item.get("number")
            if not isinstance(number, int) or isinstance(number, bool):
                error = f"pagina {pages}: issue senza numero"
                break
            issues.append(
                {
                    "number": number,
                    "title": item.get("title") if isinstance(item.get("title"), str) else "",
                    "body": item.get("body") if isinstance(item.get("body"), str) else "",
                    "state": item.get("state"),
                    "state_reason": item.get("state_reason"),
                }
            )
        if error:
            break
        link = resp.headers.get("link", "") if isinstance(resp.headers, dict) else ""
        match = LINK_NEXT_RE.search(link)
        url = match.group(1) if match else None
    numbers = [i["number"] for i in issues]
    if not error and len(numbers) != len(set(numbers)):
        error = "issue duplicate tra le pagine (lista cambiata durante la lettura)"
    return {
        "repo": repo,
        "complete": not error,
        "error": error,
        "pages": pages,
        "issues": sorted(issues, key=lambda i: i["number"]),
    }


def _find_existing(issues: list[dict], slug: str, aliases: dict[str, str]) -> list[int]:
    covered, _ = index_issues(issues, aliases)
    return sorted({r["number"] for r in covered.get(slug, [])})


def _publish(
    plan_doc: dict,
    *,
    client: Any = None,
    repo: str = "",
    apply: bool = False,
    aliases: dict[str, str] | None = None,
    fetch: Callable[..., dict] = fetch_issues,
) -> dict:
    """Senza ``apply`` elenca e basta. Con ``apply``: una POST per voce, nessun retry.

    Rilegge tutte le issue prima di ogni creazione; al primo esito incerto o
    errore si ferma e il job fallisce. Gli esiti vanno in ``results``.
    """
    items = plan_doc.get("items", []) if isinstance(plan_doc, dict) else []
    problems = validate_plan_items(items)
    if problems:
        return {"mode": "apply" if apply else "dry-run", "status": "blocked",
                "error": "; ".join(problems), "items": []}
    results: dict[str, Any] = {
        "mode": "apply" if apply else "dry-run",
        "status": "ok",
        "error": "",
        "items": [{"slug": i["slug"], "outcome": "planned" if not apply else "not_attempted"} for i in items],
    }
    if plan_doc.get("status") != "ok":
        results.update(status="blocked", error="piano non utilizzabile")
        for r in results["items"]:
            r["outcome"] = "not_attempted"
        return results
    if len(items) > min(plan_doc.get("cap", CAP), CAP):
        results.update(status="blocked", error=f"piano con {len(items)} voci oltre il tetto {CAP}")
        for r in results["items"]:
            r["outcome"] = "not_attempted"
        return results
    if not apply:
        return results
    if client is None or not repo:
        results.update(status="blocked", error="client o repository assenti")
        return results
    aliases = aliases if aliases is not None else {i["slug"]: i["slug"] for i in items}

    try:
        label = client.request("GET", f"{API}/repos/{repo}/labels/{LABEL}")
    except (AmbiguousOutcome, DisallowedURL) as exc:
        results.update(status="failed", error=f"verifica della label: {exc}")
        return results
    if label.status != 200:
        results.update(status="failed", error=f"label `{LABEL}` assente (HTTP {label.status})")
        return results

    for item, record in zip(items, results["items"]):
        listing = fetch(client, repo)
        if not listing["complete"]:
            results.update(status="failed", error=f"lista delle issue incompleta: {listing['error']}")
            return results
        existing = _find_existing(listing["issues"], item["slug"], aliases)
        if existing:
            record.update(outcome="skipped_existing", issues=existing)
            continue
        try:
            resp = client.request(
                "POST", f"{API}/repos/{repo}/issues",
                {"title": item["title"], "body": item["body"], "labels": item["labels"]},
            )
        except DisallowedURL as exc:
            record.update(outcome="failed", detail=str(exc))
            results.update(status="failed", error=f"`{item['slug']}`: destinazione non ammessa, nessuna richiesta inviata")
            return results
        except AmbiguousOutcome as exc:
            record.update(outcome="uncertain", detail=str(exc))
            results.update(status="uncertain", error=f"`{item['slug']}`: esito incerto, run fermata")
            return results
        number = resp.data.get("number") if isinstance(resp.data, dict) else None
        if resp.status >= 500 or 300 <= resp.status < 400 or (resp.status == 201 and not isinstance(number, int)):
            record.update(outcome="uncertain", detail=f"HTTP {resp.status}")
            results.update(status="uncertain", error=f"`{item['slug']}`: esito incerto, run fermata")
            return results
        if resp.status != 201:
            record.update(outcome="failed", detail=f"HTTP {resp.status}")
            results.update(status="failed", error=f"`{item['slug']}`: creazione rifiutata (HTTP {resp.status})")
            return results
        try:
            check = client.request("GET", f"{API}/repos/{repo}/issues/{number}")
        except (AmbiguousOutcome, DisallowedURL) as exc:
            record.update(outcome="uncertain", number=number, detail=f"verifica: {exc}")
            results.update(status="uncertain", error=f"`{item['slug']}`: verifica non riuscita, run fermata")
            return results
        marker = MARKER_FMT.format(slug=item["slug"], kind=item["kind"])
        checked_body = check.data.get("body") if isinstance(check.data, dict) else None
        if check.status != 200 or not isinstance(checked_body, str) or marker not in checked_body:
            record.update(outcome="uncertain", number=number, detail="marcatore non verificato")
            results.update(status="uncertain", error=f"`{item['slug']}`: #{number} senza marcatore, run fermata")
            return results
        record.update(outcome="created", number=number)
    return results


def validate_plan_items(items: Any) -> list[str]:
    """Voci del piano ben formate, prima di qualsiasi chiamata (F13)."""
    if not isinstance(items, list):
        return ["piano: `items` non è una lista"]
    errors = []
    for index, item in enumerate(items):
        if not isinstance(item, dict):
            errors.append(f"piano[{index}]: voce non è un oggetto")
            continue
        slug, kind = item.get("slug"), item.get("kind")
        if not isinstance(slug, str) or not SLUG_RE.match(slug):
            errors.append(f"piano[{index}]: slug non valido")
            continue
        if kind not in PLAN_KINDS:
            errors.append(f"piano[{slug}]: kind non valido")
        elif kind not in CANDIDATE_CLASSES and item.get("origin") != "include":
            errors.append(f"piano[{slug}]: kind {kind} ammesso solo con `include_slugs`")
        if item.get("title") != f"{TITLE_PREFIX}{slug}":
            errors.append(f"piano[{slug}]: titolo inatteso")
        body = item.get("body")
        if not isinstance(body, str) or not body.startswith(MARKER_FMT.format(slug=slug, kind=kind)):
            errors.append(f"piano[{slug}]: body senza marcatore")
        if item.get("labels") != [LABEL]:
            errors.append(f"piano[{slug}]: label inattese")
    return errors


def publish(plan_doc: Any, **kwargs: Any) -> dict:
    """Come ``_publish``; un piano malformato produce ``blocked`` (F13).

    Le eccezioni inattese possono nascere solo prima di una richiesta: le voci
    sono validate prima di ogni chiamata.
    """
    try:
        return _publish(plan_doc if isinstance(plan_doc, dict) else {}, **kwargs)
    except (KeyError, TypeError, AttributeError, ValueError) as exc:
        return {"mode": "apply" if kwargs.get("apply") else "dry-run", "status": "failed",
                "error": f"input malformato: {type(exc).__name__}: {exc}", "items": []}


# ── CLI ──────────────────────────────────────────────────────────────────────


def _now(value: str | None) -> datetime:
    return parse_utc(value) if value else datetime.now(timezone.utc)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("fetch-issues", help="lista completa delle issue (sola lettura)")
    p.add_argument("--repo", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--token-env", default="GITHUB_TOKEN")

    p = sub.add_parser("detect", help="catalogo + baseline → findings")
    p.add_argument("--catalog", required=True)
    p.add_argument("--baseline", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--acb-sha-before", default="")
    p.add_argument("--acb-sha-after", default="")
    p.add_argument("--source-commit", default="")
    p.add_argument("--now", help="istante della run (ISO, UTC); default: adesso")

    p = sub.add_parser("plan", help="findings + issue → piano")
    p.add_argument("--findings", required=True)
    p.add_argument("--issues", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--summary")
    p.add_argument("--include-slugs", default="")
    p.add_argument("--cap", type=int, default=CAP)
    p.add_argument("--run-url", default="")

    p = sub.add_parser("publish", help="pubblica il piano: SOLO con --apply")
    p.add_argument("--plan", required=True)
    p.add_argument("--results", required=True)
    p.add_argument("--findings", help="per gli alias della deduplica (con --apply)")
    p.add_argument("--repo", default="")
    p.add_argument("--apply", action="store_true", help="crea davvero le issue (non usato dal workflow v1)")
    p.add_argument("--token-env", default="GITHUB_TOKEN")

    p = sub.add_parser("check", help="esce con 1 se il piano non è utilizzabile")
    p.add_argument("--plan", required=True)
    p.add_argument("--results")

    p = sub.add_parser("freeze-baseline", help="congela la baseline (una tantum, via PR)")
    p.add_argument("--catalog", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--acb-sha", required=True)
    p.add_argument("--source-commit", required=True)
    p.add_argument("--now")

    args = parser.parse_args(argv)
    try:
        return _run(args, parser)
    except InputError as exc:
        print(f"errore di input: {exc}", file=sys.stderr)
        return 1


def _run(args: argparse.Namespace, parser: argparse.ArgumentParser) -> int:
    if args.command == "fetch-issues":
        doc = fetch_issues(HttpClient(os.environ.get(args.token_env, ""), args.repo), args.repo)
        write_text(args.out, dump_json(doc))
        print(f"issue: {len(doc['issues'])} in {doc['pages']} pagine, completa={doc['complete']} {doc['error']}")
        return 0

    if args.command == "detect":
        try:
            catalog = read_json(args.catalog)
        except InputError as exc:
            catalog = {"error": str(exc)}
        try:
            baseline = read_json(args.baseline)
        except InputError as exc:
            baseline = {"error": str(exc)}
        findings = detect(
            catalog, baseline, now=_now(args.now),
            acb_sha_before=args.acb_sha_before.strip(), acb_sha_after=args.acb_sha_after.strip(),
            source_commit=args.source_commit,
        )
        write_text(args.out, dump_json(findings))
        print(f"detect: {findings['status']}" + "".join(f"\n  - {e}" for e in findings["errors"]))
        return 0

    if args.command == "plan":
        try:
            findings = read_json(args.findings)
            issues_doc = read_json(args.issues)
        except InputError as exc:
            findings, issues_doc = {"status": "blocked", "errors": [str(exc)], "schema_version": FINDINGS_SCHEMA_VERSION}, {}
        doc = plan(findings, issues_doc, include_slugs=args.include_slugs, cap=args.cap,
                   context={"run_url": args.run_url})
        write_text(args.out, dump_json(doc))
        if args.summary:
            write_text(args.summary, render_summary(doc))
        print(f"plan: {doc['status']}, {len(doc['items'])} voci, {len(doc['deferred'])} rinviate"
              + "".join(f"\n  - {e}" for e in doc["errors"]))
        return 0

    if args.command == "publish":
        try:
            plan_doc = read_json(args.plan)
        except InputError as exc:
            plan_doc = {"status": "blocked", "errors": [str(exc)]}
        aliases = None
        if args.apply:
            if not args.findings:
                parser.error("--apply richiede --findings (alias della deduplica)")
            findings_doc = read_json(args.findings)
            aliases = findings_doc.get("aliases") if isinstance(findings_doc, dict) else None
            if not isinstance(aliases, dict):
                raise InputError("findings senza alias")
        client = HttpClient(os.environ.get(args.token_env, ""), args.repo) if args.apply else None
        results = publish(plan_doc, client=client, repo=args.repo, apply=args.apply, aliases=aliases)
        write_text(args.results, dump_json(results))
        print(f"publish ({results['mode']}): {results['status']} {results['error']}")
        return 0 if results["status"] == "ok" else 1

    if args.command == "check":
        plan_doc = read_json(args.plan)
        if not isinstance(plan_doc, dict) or plan_doc.get("status") != "ok":
            errors = plan_doc.get("errors", []) if isinstance(plan_doc, dict) else ["piano non è un oggetto"]
            print("piano bloccato:\n" + "\n".join(f"  - {e}" for e in errors), file=sys.stderr)
            return 1
        if args.results:
            results = read_json(args.results)
            if not isinstance(results, dict) or results.get("status") != "ok":
                state = results.get("status") if isinstance(results, dict) else "illeggibile"
                print(f"pubblicazione: {state}", file=sys.stderr)
                return 1
        return 0

    if args.command == "freeze-baseline":
        baseline = freeze_baseline(
            read_json(args.catalog), now=_now(args.now), acb_sha=args.acb_sha.strip(), source_commit=args.source_commit
        )
        write_text(args.out, dump_baseline(baseline))
        print(f"baseline: {len(baseline['datasets'])} dataset, frozen_at {baseline['frozen_at']}")
        return 0
    return 2


if __name__ == "__main__":
    sys.exit(main())
