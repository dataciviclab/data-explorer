"""Test per scripts/snapshot.py — snapshot dei dati (U-02, R-01).

Il contratto: l'elenco atteso è derivato da loader e progetti; uno snapshot
incompleto, alterato, vuoto, senza provenienza o stantio non è valido; un file
identico allo snapshot precedente ne conserva l'origine.
"""

import json
import sys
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
        assert "schema: index.source_commit: formato non valido" in errors
        assert "schema: index.producer: manca 'run_id'" in errors
        assert 'schema: index.producer.repository: deve valere "dataciviclab/data-explorer"' in errors

    def test_indice_assente_o_incompleto(self, tmp_path):
        assert errors_of(tmp_path) == [f"index.json assente in {tmp_path}"]
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.pop("inputs"))
        assert errors_of(tmp_path) == ["schema: index: manca 'inputs'"]

    def test_non_validato_dal_job_dati(self, tmp_path):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.update(validation={"status": "failed", "checks": []}))
        assert 'schema: index.validation.status: deve valere "passed"' in errors_of(tmp_path)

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
        # Stringa grezza del registry, precisione originale (non riformattata ai secondi).
        assert sn.loader_sources(texts, runs) == {"farmacie": "2026-12-02T00:42:04.859804+00:00"}

    def test_data_della_fonte_conserva_la_precisione_del_registry(self):
        texts = {"farmacie": "mart_rows('farmacie_italia__m') mart_rows('farmacie_bis__m')"}
        runs = {"farmacie_italia": "2026-12-05T20:21:53Z", "farmacie_bis": "2026-12-05T20:21:53.000001"}
        # La più recente vince e resta com'è nel registry, microsecondi compresi.
        assert sn.loader_sources(texts, runs) == {"farmacie": "2026-12-05T20:21:53.000001"}
        assert sn.loader_sources({"x": "mart_rows('a__m')"}, {"a": "2026-12-05T20:21:53Z"}) == {"x": "2026-12-05T20:21:53Z"}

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


class TestCambioAnno:
    """M3 di #330: al cambio dell'ultimo anno completo si rigenerano solo i
    loader che ne dipendono, anche con sorgenti e `last_run` invariati.
    Date iniettate: nessuna dipendenza dalla data reale di esecuzione."""

    DIC_2026 = datetime(2026, 12, 31, 23, 0, tzinfo=timezone.utc)
    GEN_2027 = datetime(2027, 1, 1, 4, 0, tzinfo=timezone.utc)
    SOGLIA_2027 = datetime(2027, 3, 1, 4, 0, tzinfo=timezone.utc)
    TEXTS = {
        "serie": 'anni = dataset_years("x", until="last_complete")\n',
        "kpi": "from _views import last_complete_year\nanno = last_complete_year()\n",
        "fisso": 'anni = dataset_years("y", since=2015)\n',
        "nuovo": 'anni = dataset_years("z", until="last_complete")\n',
    }

    def _base_files(self, produced, year=None):
        files = {}
        for name in ("serie", "kpi", "fisso"):
            entry = {"path": f"data/{name}.json", "produced_at": sn.iso(produced)}
            if year is not None and name != "fisso":
                entry["last_complete_year"] = year
            files[entry["path"]] = entry
        return files

    def test_stessa_regola_di_views(self):
        sys_path = str(sn.LOADERS_DIR)
        import sys  # noqa: PLC0415
        if sys_path not in sys.path:
            sys.path.insert(0, sys_path)
        from _views import last_complete_year  # noqa: PLC0415

        for moment in (self.DIC_2026, self.GEN_2027, self.SOGLIA_2027):
            assert sn.last_complete_year(moment.date()) == last_complete_year(moment.date())

    def test_dipendenza_dalla_data_riconosciuta(self):
        assert sn.year_dependent(self.TEXTS["serie"])
        assert sn.year_dependent(self.TEXTS["kpi"])
        assert not sn.year_dependent(self.TEXTS["fisso"])
        assert not sn.year_dependent("# last_completed non è il marcatore\nx = 1\n")

    def test_passaggio_2026_2027_invalida_solo_i_loader_dipendenti(self):
        base = self._base_files(self.DIC_2026, year=2025)
        current = sn.last_complete_year(self.SOGLIA_2027.date())
        assert current == 2026
        # "nuovo" non ha file nella base: lo rigenera già il diff dei loader
        assert sn.year_invalidations(self.TEXTS, base, current) == ["kpi", "serie"]

    def test_stesso_anno_nessuna_invalidazione(self):
        base = self._base_files(self.DIC_2026, year=2025)
        for moment in (self.DIC_2026, self.GEN_2027, self.SOGLIA_2027 - timedelta(days=1)):
            current = sn.last_complete_year(moment.date())
            assert sn.year_invalidations(self.TEXTS, base, current) == []

    def test_base_precedente_a_m3_usa_produced_at(self):
        assert sn.year_invalidations(self.TEXTS, self._base_files(self.DIC_2026), 2025) == []
        assert sn.year_invalidations(self.TEXTS, self._base_files(self.DIC_2026), 2026) == ["kpi", "serie"]

    @pytest.mark.parametrize("giorno", [(1, 1), (1, 15), (2, 28)])
    @pytest.mark.parametrize("oggi", [2025, 2026])
    def test_base_precedente_di_inizio_anno_ha_anno_sconosciuto(self, giorno, oggi):
        """Prodotto con la vecchia regola può contenere il 2026: si rigenera
        sempre, prima e dopo la soglia. Con l'anno registrato non serve."""
        prodotto = datetime(2027, *giorno, 4, 0, tzinfo=timezone.utc)
        base = self._base_files(prodotto)
        assert sn.recorded_year(base["data/kpi.json"]) is None
        assert sn.year_invalidations(self.TEXTS, base, oggi) == ["kpi", "serie"]
        assert sn.year_invalidations(self.TEXTS, self._base_files(prodotto, year=oggi), oggi) == []

    def test_base_precedente_dalla_soglia_in_poi_ha_anno_noto(self):
        assert sn.recorded_year(self._base_files(self.SOGLIA_2027)["data/kpi.json"]) == 2026

    def test_rigenerato_con_contenuto_identico_registra_il_nuovo_anno(self, tmp_path):
        """Se il loader rigira nel 2027 e l'output non cambia, l'origine resta
        quella della base ma l'anno registrato è il nuovo: il giorno dopo non si
        rigenera di nuovo (nessuna rigenerazione a ogni esecuzione)."""
        _write(tmp_path / "data" / "serie.json", "[1]")
        old = sn.describe(tmp_path, "data/serie.json", "loader", "p", self.DIC_2026, None, None, year=2025)
        new = sn.describe(tmp_path, "data/serie.json", "loader", "p", self.GEN_2027, old, SHA_B, year=2026)
        assert new["produced_at"] == old["produced_at"] and new["reused_from"] == SHA_B
        assert new["last_complete_year"] == 2026
        files = {"data/serie.json": new}
        assert sn.year_invalidations({"serie": self.TEXTS["serie"]}, files, 2026) == []

    def test_loader_senza_dipendenza_non_registra_l_anno(self, tmp_path):
        _write(tmp_path / "data" / "fisso.json", "[1]")
        entry = sn.describe(tmp_path, "data/fisso.json", "loader", "p", self.GEN_2027, None, None)
        assert "last_complete_year" not in entry

    def test_anno_non_intero_non_valido(self, tmp_path):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i["files"][0].update(last_complete_year="2026"))
        assert "schema: index.files[0].last_complete_year: tipo non valido (atteso integer)" in errors_of(tmp_path)

    def test_loader_reali_dipendenti_dalla_data(self):
        """Sul repository: i loader con `until="last_complete"` o
        `last_complete_year()` sono dipendenti, gli altri no."""
        names = sn.loader_names()
        texts = {n: (sn.LOADERS_DIR / f"{n}.json.py").read_text(encoding="utf-8") for n in names}
        dependent = {n for n, t in texts.items() if sn.year_dependent(t)}
        assert {"attivita-aula", "produzione-elettrica-fonti", "irpef-regioni"} <= dependent
        assert "catalog" not in dependent and "themes" not in dependent
        assert len(dependent) < len(names)
        base = {f"data/{n}.json": {"produced_at": sn.iso(self.DIC_2026), "last_complete_year": 2025} for n in names}
        assert set(sn.year_invalidations(texts, base, 2026)) == dependent


class TestBootstrap:
    def test_senza_base_serve_full(self, tmp_path, capsys):
        code = sn.main(["build", "--out", str(tmp_path / "out"), "--trigger", "schedule"])
        assert code == 2
        assert "--full" in capsys.readouterr().err
        assert not (tmp_path / "out").exists()


class TestImprontaFuoriDalloSnapshot:
    def test_projects_inputs_json_non_e_un_file_atteso(self, tmp_path):
        """L'impronta di ensure-projects (#326) non entra nello snapshot."""
        make_snapshot(tmp_path)
        _write(tmp_path / "projects" / "projects.inputs.json", "{}")
        assert "completezza: file su disco non indicizzato projects/projects.inputs.json" in errors_of(tmp_path)
        assert all("inputs.json" not in rel for rel in sn.expected_files(["a"], {"projects": []}))


class TestFreschezzaOperativa:
    """Decisione del 05/12: l'indice si pubblica a ogni run riuscita;
    generated_at resta quello dei dati, last_run e validated_at avanzano."""

    RUN = {"run_id": 9, "run_attempt": 1, "trigger": "schedule"}
    LATER = NOW + timedelta(days=1)

    def _index(self, tmp_path, name):
        directory = tmp_path / name
        return make_snapshot(directory), directory

    def test_dati_invariati_conservano_generated_at(self, tmp_path):
        base, _ = self._index(tmp_path, "base")
        new, _ = self._index(tmp_path, "new")
        new["generated_at"] = new["snapshot_id"] = "altro"
        out = sn.apply_run(new, base, self.LATER, self.RUN)
        assert out["generated_at"] == base["generated_at"]
        assert out["snapshot_id"] == base["snapshot_id"]
        assert out["producer"] == base["producer"]
        assert out["last_run"] == {"at": sn.iso(self.LATER), "run_id": 9, "run_attempt": 1,
                                   "trigger": "schedule", "data_changed": False}
        # validated_at si registra solo a validazione riuscita (mark_validated), non qui
        assert "validated_at" not in out["validation"]

    def test_dati_cambiati_nuovo_generated_at(self, tmp_path):
        base, _ = self._index(tmp_path, "base")
        new, directory = self._index(tmp_path, "new")
        _write(directory / "data" / "farmacie.json", json.dumps([{"name": "nuovo"}]))
        new["files"] = [sn.describe(directory, f["path"], f["kind"], "t", self.LATER, None, None)
                        for f in new["files"]]
        new["generated_at"] = sn.iso(self.LATER)
        out = sn.apply_run(new, base, self.LATER, self.RUN)
        assert out["generated_at"] == sn.iso(self.LATER)
        assert out["last_run"]["data_changed"] is True

    def test_solo_metadati_diversi_non_sono_dati_nuovi(self, tmp_path):
        base, _ = self._index(tmp_path, "base")
        new, _ = self._index(tmp_path, "new")
        new["inputs"][0]["fetched_at"] = sn.iso(self.LATER)
        new["files"][0]["produced_at"] = sn.iso(self.LATER)
        assert sn.data_unchanged(new["files"], base)

    def test_bootstrap_e_dati_cambiati(self, tmp_path):
        new, _ = self._index(tmp_path, "new")
        assert sn.apply_run(new, None, NOW, self.RUN)["last_run"]["data_changed"] is True

    def test_indice_con_last_run_valido(self, tmp_path):
        index = make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: sn.apply_run(i, index, NOW, self.RUN))
        assert errors_of(tmp_path) == []

    FULL = {"run_id": 9, "run_attempt": 1, "trigger": "schedule"}

    @pytest.mark.parametrize("last_run,message", [
        ({**FULL, "at": "ieri", "data_changed": True}, "schema: index.last_run.at: formato non valido"),
        ({**FULL, "at": "2026-12-04T05:00:00Z", "data_changed": "no"},
         "schema: index.last_run.data_changed: tipo non valido (atteso boolean)"),
        ({**FULL, "at": "2026-12-03T05:00:00Z", "data_changed": False}, "generated_at successivo"),
        ({**FULL, "run_id": 0, "at": "2026-12-04T05:00:00Z", "data_changed": True}, "schema: index.last_run.run_id: minimo 1"),
    ])
    def test_last_run_non_valido(self, tmp_path, last_run, message):
        make_snapshot(tmp_path)
        rewrite_index(tmp_path, lambda i: i.update(last_run=last_run))
        assert any(message in e for e in errors_of(tmp_path))

    def test_run_fallita_non_fa_avanzare_last_run(self, tmp_path):
        """Una run che fallisce (qui: bootstrap senza --full) esce prima di
        scrivere l'indice: nessun last_run nuovo da pubblicare."""
        out = tmp_path / "out"
        assert sn.main(["build", "--out", str(out), "--trigger", "schedule"]) == 2
        assert not (out / "index.json").exists()


class TestWorkflowDati:
    def test_pubblicazione_solo_dopo_build_riuscito_e_senza_salto_a_dati_invariati(self):
        import yaml  # noqa: PLC0415
        workflow = yaml.safe_load((sn.ROOT / ".github/workflows/data.yml").read_text(encoding="utf-8"))
        steps = workflow["jobs"]["snapshot"]["steps"]
        publish = next(s for s in steps if s.get("id") == "publish")
        assert "if" not in publish  # gira solo se il build e la validazione sono riusciti
        assert "nessuna pubblicazione" not in publish["run"]
        assert 'git -C "$dir" push origin "HEAD:refs/heads/${SNAPSHOT_BRANCH}"' in publish["run"]
        assert "--force" not in publish["run"]


class TestTempiEProvenienza:
    """M2 (review di Codex): validated_at al termine della validazione riuscita;
    fetched_at = acquisizione effettiva del registry, non l'ora della run."""

    def test_validated_at_e_last_run_al_completamento(self, tmp_path):
        index = make_snapshot(tmp_path)
        sn.apply_run(index, None, NOW, {"run_id": 9, "run_attempt": 1, "trigger": "schedule"})
        done = NOW + timedelta(minutes=7, seconds=3)
        sn.mark_validated(index, done)
        assert index["validation"]["validated_at"] == "2026-12-04T04:07:03Z"
        assert index["last_run"]["at"] == "2026-12-04T04:07:03Z"
        assert index["generated_at"] == sn.iso(NOW)  # i dati restano dell'inizio della run

    def test_registry_dalla_cache_conserva_la_data_di_acquisizione(self, tmp_path):
        import os  # noqa: PLC0415

        cache = tmp_path / "topic_index.json"
        cache.write_text("{}", encoding="utf-8")
        acquired = (NOW - timedelta(minutes=40)).timestamp()
        os.utime(cache, (acquired, acquired))
        assert sn.registry_acquired_at(cache, NOW) == NOW - timedelta(minutes=40)
        entry = sn.acb_input({"updated_at": "2026-12-04T00:10:00Z"}, NOW, cache, 26)
        assert entry["fetched_at"] == "2026-12-04T03:20:00Z"

    def test_registry_senza_cache_acquisito_adesso(self, tmp_path):
        assert sn.registry_acquired_at(tmp_path / "assente.json", NOW) == NOW
        assert sn.registry_acquired_at(None, NOW) == NOW


def test_gli_avvisi_dei_produttori_arrivano_intatti_al_runner(capfd):
    """`run` non cattura né prefissa lo stderr: il runner GitHub interpreta i
    comandi `::warning::` anche lì, se stanno a inizio riga (DE#390)."""
    sn.run([sys.executable, "-c", "import sys; print('::warning::scheda fuori cartella', file=sys.stderr)"])
    assert "::warning::scheda fuori cartella" in capfd.readouterr().err.splitlines()
