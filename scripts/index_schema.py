"""Validazione dell'indice degli snapshot contro lo schema JSON canonico (U-02).

Lo schema canonico vive in lab-ops
(`proposals/platform-redesign/schemas/snapshot-index.schema.json`); qui ne
versioniamo una **copia byte per byte** in `schemas/snapshot-index.schema.json`
(blob git e commit di origine in `CANONICAL_SCHEMA`), così il build non dipende
da fetch remoti. `tests/test_index_schema.py` verifica l'identità con lab-ops
quando la copia locale di lab-ops è disponibile (`LAB_OPS_DIR`).

Il validatore interpreta il sottoinsieme di JSON Schema 2020-12 usato dallo
schema: `$ref` locali, `type`, `const`, `enum`, `pattern`, `required`,
`properties`, `additionalProperties` (falso o schema), `items`, `minItems`,
`minimum`, `oneOf`. `format` è un'annotazione (come nello standard) e
`description`/`title` sono documentazione. **Una parola chiave non gestita è un
errore**: se lo schema cambia, il validatore non la ignora in silenzio.

La stessa logica, con gli stessi messaggi, è in `scripts/index-schema.mjs`; le
fixture condivise in `tests/fixtures/snapshot-index/` tengono allineati i due.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
SCHEMA_PATH = ROOT / "schemas" / "snapshot-index.schema.json"
CANONICAL_SCHEMA = {
    "repository": "dataciviclab/lab-ops",
    "path": "proposals/platform-redesign/schemas/snapshot-index.schema.json",
    "commit": "ac3a2ee",
    "blob": "f9635494a8a15843feaecffa60af45ba9678947e",
}

_ANNOTATIONS = {"$schema", "$id", "$defs", "title", "description", "format"}
_HANDLED = {
    "$ref", "type", "const", "enum", "pattern", "required", "properties",
    "additionalProperties", "items", "minItems", "minimum", "oneOf",
}


def load_schema(path: Path | None = None) -> dict:
    return json.loads((path or SCHEMA_PATH).read_text(encoding="utf-8"))


def _type_ok(value: Any, name: str) -> bool:
    if name == "null":
        return value is None
    if name == "boolean":
        return isinstance(value, bool)
    if name == "integer":
        return isinstance(value, int) and not isinstance(value, bool)
    if name == "number":
        return isinstance(value, (int, float)) and not isinstance(value, bool)
    if name == "string":
        return isinstance(value, str)
    if name == "array":
        return isinstance(value, list)
    if name == "object":
        return isinstance(value, dict)
    raise ValueError(f"tipo JSON Schema non gestito: {name}")


def _resolve(root: dict, ref: str) -> dict:
    if not ref.startswith("#/"):
        raise ValueError(f"$ref non locale non gestito: {ref}")
    node: Any = root
    for part in ref[2:].split("/"):
        node = node[part]
    return node


def _show(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def _check(value: Any, schema: dict, root: dict, where: str, errors: list[str]) -> None:
    unknown = set(schema) - _HANDLED - _ANNOTATIONS
    if unknown:
        raise ValueError(f"parole chiave JSON Schema non gestite: {sorted(unknown)}")
    if "$ref" in schema:
        _check(value, _resolve(root, schema["$ref"]), root, where, errors)
    if "oneOf" in schema:
        matches = 0
        for option in schema["oneOf"]:
            sub: list[str] = []
            _check(value, option, root, where, sub)
            matches += not sub
        if matches != 1:
            errors.append(f"schema: {where}: valore non ammesso {_show(value)}")
            return
    if "type" in schema:
        types = schema["type"] if isinstance(schema["type"], list) else [schema["type"]]
        if not any(_type_ok(value, t) for t in types):
            errors.append(f"schema: {where}: tipo non valido (atteso {'|'.join(types)})")
            return
    if "const" in schema and value != schema["const"]:
        errors.append(f"schema: {where}: deve valere {_show(schema['const'])}")
    if "enum" in schema and value not in schema["enum"]:
        errors.append(f"schema: {where}: valore non ammesso {_show(value)}")
    if "pattern" in schema and isinstance(value, str) and not re.search(schema["pattern"], value, re.ASCII):
        errors.append(f"schema: {where}: formato non valido")
    if "minimum" in schema and isinstance(value, (int, float)) and not isinstance(value, bool) \
            and value < schema["minimum"]:
        errors.append(f"schema: {where}: minimo {schema['minimum']}")
    if isinstance(value, dict):
        for key in schema.get("required", []):
            if key not in value:
                errors.append(f"schema: {where}: manca '{key}'")
        props = schema.get("properties", {})
        extra = schema.get("additionalProperties", True)
        for key in sorted(value):
            child = f"{where}.{key}"
            if key in props:
                _check(value[key], props[key], root, child, errors)
            elif extra is False:
                errors.append(f"schema: {where}: proprietà non ammessa '{key}'")
            elif isinstance(extra, dict):
                _check(value[key], extra, root, child, errors)
    if isinstance(value, list):
        if "minItems" in schema and len(value) < schema["minItems"]:
            errors.append(f"schema: {where}: almeno {schema['minItems']} elementi")
        if "items" in schema:
            for i, item in enumerate(value):
                _check(item, schema["items"], root, f"{where}[{i}]", errors)


def duplicate_paths(index: Any) -> list[str]:
    """Percorsi ripetuti in `files[]`, controllati prima di ogni conversione in mappa."""
    files = index.get("files") if isinstance(index, dict) else None
    if not isinstance(files, list):
        return []
    seen: set[str] = set()
    errors = []
    for entry in files:
        path = entry.get("path") if isinstance(entry, dict) else None
        if isinstance(path, str):
            if path in seen:
                errors.append(f"schema: index.files: percorso duplicato {path}")
            seen.add(path)
    return errors


def validate_index(index: Any, schema: dict | None = None) -> list[str]:
    """Errori dell'indice rispetto allo schema canonico (vuoto = valido)."""
    root = schema or load_schema()
    errors: list[str] = []
    _check(index, root, root, "index", errors)
    return errors + duplicate_paths(index)
