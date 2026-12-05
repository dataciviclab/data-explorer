"""Test per scripts/snapshot.py — snapshot dei dati (U-02, R-01).

Il contratto: l'elenco atteso è derivato da loader e progetti; uno snapshot
incompleto, alterato, vuoto, senza provenienza o stantio non è valido; un file
identico allo snapshot precedente ne conserva l'origine.
"""

import json
from datetime import datetime, timedelta, timezone

import pytest

from scripts import snapshot as sn

NOW = datetime(2026, 12, 4, 4, 0, tzinfo=timezone.utc)
SHA_A = "a" * 40
SHA_B = "b" * 40


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def make_snapshot(directory, loaders=("catalog", "farmacie"), slugs=("open-inps",), source_at=None):
    """Snapshot valido minimo, con indice coerente con i file."""
    for name in loaders:
        _write(directory / "data" / f"{name}.json", json.dumps([{"name": name}]))
    _write(directory / "cards" / "cards.json", json.dumps({"farmacie": {"fingerprint": "x"}}))
    _write(
        directory / "projects" / "projects.json",
        json.dumps({"generated_at": "2026-12-03T12:00:00", "projects": [{"slug": s} for s in slugs]}),
    )
    for slug in slugs:
        _write(directory / "projects" / "pages" / f"{slug}.md", f"---\ntitle: {slug}\n---\n")
    expected = sn.expected_files(list(loaders), {"projects": [{"slug": s} for s in slugs]})
    files = [sn.describe(directory, rel, kind, "test", NOW, None, None) for rel, kind in expected.items()]
    index = {
        "schema_version": 1,
        "snapshot_id": "2026-12-04T04:00:00Z-1",
        "generated_at": sn.iso(NOW),
        "producer": {"repository": "dataciviclab/data-explorer", "workflow": "data.yml",
                     "run_id": 1, "run_attempt": 1, "trigger": "schedule"},
        "source_commit": SHA_A,
        "parent_snapshot": None,
        "inputs": [{"id": "acb_topic_index", "url": sn.ACB_TOPIC_INDEX_URL,
                    "source_updated_at": source_at or "2026-12-04T00:10:00",
                    "fetched_at": sn.iso(NOW), "sha256": "0" * 64, "freshness": "fresh"}],
        "files": files,
        "validation": {"status": "passed", "checks": ["schema"]},
    }
    _write(directory / "index.json", json.dumps(index))
    return index


def rewrite_index(directory, mutate):
    path = directory / "index.json"
    index = json.loads(path.read_text(encoding="utf-8"))
    mutate(index)
    path.write_text(json.dumps(index), encoding="utf-8")


def errors_of(directory, loaders=("catalog", "farmacie"), **kwargs):
    errors, _ = sn.validate(directory, loaders=list(loaders), now=NOW, **kwargs)
    return errors


class TestElencoAtteso:
    def test_derivato_da_loader_e_progetti(self):
        expected = sn.expected_files(["b", "a"], {"projects": [{"slug": "open-inps"}, {"slug": "ecosistema"}]})
        assert list(expected) == [
            "cards/cards.json", "data/a.json", "data/b.json",
            "projects/pages/open-inps.md", "projects/projects.json",
        ]
        assert expected["projects/pages/open-inps.md"] == "project_page"

    def test_le_pagine_sorgente_non_sono_artefatti(self):
        assert sn.project_slugs({"projects": [{"slug": "index"}, {"slug": "ecosistema"}]}) == []

    @pytest.mark.parametrize("doc", [{}, {"projects": [{"slug": "../x"}]}, {"projects": [{}]}])
    def test_projects_non_valido_e_un_errore(self, doc):
        with pytest.raises(ValueError):
            sn.project_slugs(doc)

    def test_loader_dal_filesystem(self, tmp_path):
        for name in ("farmacie", "catalog"):
            (tmp_path / f"{name}.json.py").write_text("", encoding="utf-8")
        (tmp_path / "_util.py").write_text("", encoding="utf-8")
        assert sn.loader_names(tmp_path) == ["catalog", "farmacie"]


class TestValidazione:
    def test_snapshot_valido(self, tmp_path):
        make_snapshot(tmp_path)
        assert errors_of(tmp_path) == []

    def test_manca_un_loader_dichiarato(self, tmp_path):
        make_snapshot(tmp_path)
        errors = errors_of(tmp_path, loaders=("catalog", "farmacie", "nuovo"))
        assert "completezza: manca data/nuovo.json" in errors

    def test_manca_una_pagina_progetto(self, tmp_path):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.update(files=[f for f in i["files"] if "pages" not in f["path"]]))
        (tmp_path / "projects" / "pages" / "open-inps.md").unlink()
        assert "completezza: manca projects/pages/open-inps.md" in errors_of(tmp_path)

    def test_file_in_piu_su_disco(self, tmp_path):
        make_snapshot(tmp_path)
        _write(tmp_path / "data" / "orfano.json", "[1]")
        assert any("non indicizzato data/orfano.json" in e for e in errors_of(tmp_path))

    def test_file_alterato(self, tmp_path):
        make_snapshot(tmp_path)
        _write(tmp_path / "data" / "farmacie.json", json.dumps([{"name": "altro"}]))
        errors = errors_of(tmp_path)
        assert "checksum: sha256 diverso per data/farmacie.json" in errors

    def test_output_vuoto(self, tmp_path):
        make_snapshot(tmp_path)
        _write(tmp_path / "data" / "farmacie.json", "[]")
        rewrite_index(tmp_path, lambda i: i.update(files=[
            sn.describe(tmp_path, f["path"], f["kind"], "t", NOW, None, None) for f in i["files"]
        ]))
        assert "contenuto: output vuoto in data/farmacie.json" in errors_of(tmp_path)

    def test_json_troncato(self, tmp_path):
        make_snapshot(tmp_path)
        _write(tmp_path / "data" / "farmacie.json", '[{"name": ')
        rewrite_index(tmp_path, lambda i: i.update(files=[
            sn.describe(tmp_path, f["path"], f["kind"], "t", NOW, None, None)
            if f["path"] != "data/farmacie.json" else {**f, "sha256": sn.sha256_file(tmp_path / f["path"]),
                                                      "bytes": (tmp_path / f["path"]).stat().st_size}
            for f in i["files"]
        ]))
        assert any(e.startswith("contenuto: JSON non valido in data/farmacie.json") for e in errors_of(tmp_path))

    def test_senza_provenienza(self, tmp_path):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.update(source_commit="abc", producer={"repository": "x"}))
        errors = errors_of(tmp_path)
        assert "provenienza: source_commit non è uno SHA di 40 caratteri" in errors
        assert "provenienza: producer.run_id mancante" in errors

    def test_indice_assente_o_incompleto(self, tmp_path):
        assert errors_of(tmp_path) == [f"index.json assente in {tmp_path}"]
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.pop("inputs"))
        assert errors_of(tmp_path) == ["indice: manca 'inputs'"]

    def test_non_validato_dal_job_dati(self, tmp_path):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.update(validation={"status": "failed", "checks": []}))
        assert "indice: validation.status diverso da 'passed'" in errors_of(tmp_path)

    def test_fonte_stantia_errore_nel_job_dati_avviso_nel_sito(self, tmp_path):
        make_snapshot(tmp_path, source_at="2026-12-02T00:00:00Z")
        assert any(e.startswith("freschezza: acb_topic_index") for e in errors_of(tmp_path))
        errors, warnings = sn.validate(tmp_path, loaders=["catalog", "farmacie"], now=NOW, stale="warn")
        assert errors == []
        assert any(w.startswith("freschezza: acb_topic_index") for w in warnings)


class TestRiusoEFreschezza:
    def test_file_identico_conserva_origine(self, tmp_path):
        _write(tmp_path / "data" / "a.json", "[1]")
        first = sn.describe(tmp_path, "data/a.json", "loader", "t", NOW - timedelta(days=2), None, None)
        again = sn.describe(tmp_path, "data/a.json", "loader", "t", NOW, first, SHA_B)
        assert again["produced_at"] == first["produced_at"]
        assert again["reused_from"] == SHA_B
        later = sn.describe(tmp_path, "data/a.json", "loader", "t", NOW + timedelta(days=1), again, SHA_A)
        assert later["reused_from"] == SHA_B  # l'origine resta il primo snapshot che lo ha prodotto

    def test_file_cambiato_ha_nuova_data(self, tmp_path):
        _write(tmp_path / "data" / "a.json", "[1]")
        first = sn.describe(tmp_path, "data/a.json", "loader", "t", NOW - timedelta(days=2), None, None)
        _write(tmp_path / "data" / "a.json", "[2]")
        again = sn.describe(tmp_path, "data/a.json", "loader", "t", NOW, first, SHA_B)
        assert again["produced_at"] == sn.iso(NOW)
        assert again["reused_from"] is None

    def test_dataset_con_last_run_cambiato(self):
        before = {"a": "2026-12-01T00:00:00+00:00", "b": "2026-12-01T00:00:00+00:00"}
        after = {"a": "2026-12-01T00:00:00+00:00", "b": "2026-12-03T00:00:00+00:00", "c": "2026-12-03"}
        assert sn.changed_datasets(before, after) == ["b", "c"]

    def test_data_della_fonte_per_loader(self):
        texts = {"farmacie": "mart_rows('farmacie_italia__m')", "altro": "nulla"}
        runs = {"farmacie_italia": "2026-12-02T00:42:04.859804+00:00", "x": "2026-12-03T00:00:00+00:00"}
        assert sn.loader_sources(texts, runs) == {"farmacie": "2026-12-02T00:42:04Z"}

    def test_data_acb_senza_fuso_letta_come_utc(self, tmp_path):
        registry = {"updated_at": "2026-12-03T12:19:02.543939", "datasets": [
            {"slug": "a", "last_run": {"at": "2026-12-02T00:00:00+00:00"}}, {"slug": "b"},
        ]}
        entry = sn.acb_input(registry, NOW, tmp_path / "assente.json", 26)
        assert entry["freshness"] == "fresh"
        assert entry["source_updated_at_note"].startswith("senza fuso orario")
        assert entry["dataset_last_runs"] == {"a": "2026-12-02T00:00:00+00:00"}
        stale = sn.acb_input(registry, NOW + timedelta(days=3), None, 26)
        assert stale["freshness"] == "stale"


class TestReport:
    def test_loader_invalidati_senza_output(self, tmp_path):
        report = tmp_path / "report.txt"
        report.write_text("a\nb\n", encoding="utf-8")
        _write(tmp_path / "data" / "a.json", "[1]")
        assert sn.check_report(report, tmp_path / "data") == ["b"]


class TestRecuperoLastRun:
    """Regressione: una base senza `last_run` non deve forzare un refresh completo."""

    CURRENT = {"a": "2026-12-03T00:00:00+00:00", "b": "2026-12-03T00:00:00+00:00"}

    def _base(self, runs):
        source = {"id": "acb_topic_index"}
        if runs is not None:
            source["dataset_last_runs"] = runs
        return {"inputs": [source]}

    @pytest.mark.parametrize("runs", [None, {}])
    def test_base_senza_last_run_non_marca_tutti_i_dataset(self, runs):
        datasets, note = sn.datasets_to_refresh(self._base(runs), ["x"], self.CURRENT)
        assert datasets == ["x"]
        assert "recupero dei data_updated saltato" in note

    def test_base_senza_ingresso_acb(self):
        datasets, note = sn.datasets_to_refresh({"inputs": []}, [], self.CURRENT)
        assert datasets == []
        assert "saltato" in note

    def test_bootstrap_senza_base(self):
        assert sn.datasets_to_refresh(None, ["x"], self.CURRENT) == (["x"], "")

    def test_base_con_last_run_recupera_solo_i_cambiati(self):
        base = self._base({"a": "2026-12-03T00:00:00+00:00", "b": "2026-12-01T00:00:00+00:00"})
        datasets, note = sn.datasets_to_refresh(base, ["x"], self.CURRENT)
        assert datasets == ["b", "x"]
        assert note.startswith("last_run cambiato")
