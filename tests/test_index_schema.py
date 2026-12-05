"""Validatore Python dell'indice contro lo schema canonico (U-02, H1).

Le fixture in `tests/fixtures/snapshot-index/` sono condivise con
`tests/index-schema.test.mjs`: stessi casi, stessi errori, nello stesso ordine.
"""

import copy
import hashlib
import json
import os
from pathlib import Path

import pytest

from scripts import index_schema as ix

FIXTURES = Path(__file__).parent / "fixtures" / "snapshot-index"
CASES = json.loads((FIXTURES / "cases.json").read_text(encoding="utf-8"))["cases"]


def _load(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES, ids=[c["file"] for c in CASES])
def test_fixture_condivise(case):
    assert ix.validate_index(_load(case["file"])) == case["errors"]


def test_retrocompatibile_con_gli_indici_del_lotto_b():
    doc = _load("valido-lotto-b.json")
    assert "last_run" not in doc and "validated_at" not in doc["validation"]
    assert ix.validate_index(doc) == []


def test_copia_byte_per_byte_dello_schema_canonico():
    """Blob git della copia = blob dello schema in lab-ops al commit dichiarato."""
    data = ix.SCHEMA_PATH.read_bytes()
    blob = hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()  # noqa: S324 — id git, non sicurezza
    assert blob == ix.CANONICAL_SCHEMA["blob"]
    assert b"\r\n" not in data


@pytest.mark.skipif(not os.environ.get("LAB_OPS_DIR"), reason="LAB_OPS_DIR non impostata: confronto con lab-ops saltato")
def test_identica_alla_copia_di_lab_ops():
    canonical = Path(os.environ["LAB_OPS_DIR"]) / ix.CANONICAL_SCHEMA["path"]
    assert canonical.read_bytes() == ix.SCHEMA_PATH.read_bytes()


def test_parola_chiave_non_gestita_e_un_errore():
    schema = copy.deepcopy(ix.load_schema())
    schema["properties"]["generated_at"] = {"type": "string", "maxLength": 30}
    with pytest.raises(ValueError, match="maxLength"):
        ix.validate_index(_load("valido-lotto-c.json"), schema)


def test_concorda_con_jsonschema_se_disponibile():
    """Controprova con l'implementazione di riferimento (Draft 2020-12)."""
    jsonschema = pytest.importorskip("jsonschema")
    validator = jsonschema.Draft202012Validator(ix.load_schema())
    for case in CASES:
        doc = _load(case["file"])
        reference_ok = not list(validator.iter_errors(doc))
        ours = [e for e in ix.validate_index(doc) if "percorso duplicato" not in e]
        assert reference_ok == (not ours), case["file"]
