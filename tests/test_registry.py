"""Test per _registry.py — catalogo e temi explorer.

Contratto:
  - load_registry(): carica topic_index.json da ACB, flat list + signals_by_id
  - resolve_url_slug(): slug DI (underscore) → URL slug (hyphen), con override editoriali
  - build_themes(): temi dinamici da category registry; entrano i dataset
    con pagina explorer e categoria mappata (lo stage registry è irrilevante)
  - theme_for_category()/load_themes_config(): config editoriale catalog/themes.json
  - build_catalog(): output consumato da index/temi/sidebar
"""
import os
from unittest.mock import patch

from src.data._registry import (
    THEMES_CONFIG_PATH,
    build_catalog,
    build_themes,
    load_themes_config,
    resolve_url_slug,
    theme_for_category,
)


def _registry_entry(slug, category, stage="published", name=None):
    return {
        "slug": slug,
        "name": name or slug,
        "category": category,
        "stage": stage,
        "period": {"start": 2020, "end": 2024},
        "source": "Fonte",
    }


class TestLoadRegistry:
    def test_loads_from_acb_and_flattens(self):
        """load_registry() fetches topic_index.json from ACB and flattens datasets."""
        import src.data._registry as mod
        # Reset cache
        mod._REGISTRY_CACHE = None

        fake_topic_index = {
            "generated_at": "2026-09-04T10:00:00",
            "datasets": {
                "source-a": [
                    {"slug": "ds_a", "name": "DS A", "stage": "published",
                     "registry_source": "repo-a", "category": "ambiente",
                     "location": {"type": "gcs", "path": "gs://b/ds_a"}},
                ],
                "source-b": [
                    {"slug": "ds_b", "name": "DS B", "stage": "incubating",
                     "registry_source": "repo-b", "category": "sanita"},
                ],
            },
        }
        with patch.object(mod, "fetch_json", return_value=fake_topic_index):
            reg = mod.load_registry()

        assert len(reg["datasets"]) == 2
        slugs = {d["slug"] for d in reg["datasets"]}
        assert slugs == {"ds_a", "ds_b"}
        # registry_source preserved
        by_slug = {d["slug"]: d for d in reg["datasets"]}
        assert by_slug["ds_a"]["registry_source"] == "repo-a"
        assert by_slug["ds_b"]["registry_source"] == "repo-b"
        # clean_rows not in signals when absent
        assert "ds_a" not in reg["signals_by_id"]

    def test_cache_returns_same_object(self):
        """load_registry() caches per process."""
        import src.data._registry as mod
        mod._REGISTRY_CACHE = None

        fake = {"generated_at": "t", "datasets": {"s": [{"slug": "x"}]}}
        with patch.object(mod, "fetch_json", return_value=fake):
            r1 = mod.load_registry()
            r2 = mod.load_registry()
        assert r1 is r2


class TestResolveUrlSlug:
    def test_default_mechanical(self):
        assert resolve_url_slug("aci_prime_iscrizioni_autovetture") == "aci-prime-iscrizioni-autovetture"

    def test_editorial_override(self):
        assert resolve_url_slug("ispra_ru_base") == "rifiuti-urbani"
        assert resolve_url_slug("ade_cinque_per_mille") == "cinque-per-mille"
        assert resolve_url_slug("mit_incidentalita_mensile") == "mit-incidentalita"


class TestThemesConfig:
    def test_config_exists_and_has_temi(self):
        assert os.path.exists(THEMES_CONFIG_PATH)
        temi = load_themes_config()
        assert len(temi) >= 6
        slugs = {t["slug"] for t in temi}
        assert {"territorio-ambiente", "sanita", "giustizia"} <= slugs

    def test_theme_for_category_mapped(self):
        assert theme_for_category("ambiente") == "territorio-ambiente"
        assert theme_for_category("sanita") == "sanita"

    def test_theme_for_category_unmapped(self):
        assert theme_for_category("normativa") is None
        assert theme_for_category("politica") == "politica"


class TestBuildThemes:
    def test_page_e_mapped_category_indipendentemente_dallo_stage(self):
        registry = {"datasets": [
            _registry_entry("rifiuti_urbani", "ambiente"),         # override → rifiuti-urbani
            _registry_entry("capacita_rinnovabile", "energia"),    # → capacita-rinnovabile
            _registry_entry("incubante", "ambiente", stage="incubating"),  # pagina + cat mappata → incluso
            _registry_entry("senza_pagina", "ambiente"),           # senza pagina explorer → escluso
            _registry_entry("politico", "politica"),               # category mappata ma senza pagina → escluso
        ]}
        has_page = {"rifiuti-urbani", "capacita-rinnovabile", "incubante"}
        themes = build_themes(registry, page_exists=lambda s: s in has_page)
        ta = next(t for t in themes if t["slug"] == "territorio-ambiente")
        assert sorted(ta["datasets"]) == ["capacita-rinnovabile", "incubante", "rifiuti-urbani"]

    def test_tema_senza_risultati_resta_con_datasets_vuoti(self):
        registry = {"datasets": [_registry_entry("politico", "politica")]}
        themes = build_themes(registry, page_exists=lambda s: True)
        assert len(themes) == len(load_themes_config())
        assert all(isinstance(t["datasets"], list) for t in themes)


class TestBuildCatalog:
    def test_catalog_contract(self):
        registry = {"updated_at": "2026-08-08", "datasets": [
            {**_registry_entry("rifiuti_urbani", "ambiente"), "registry_source": "repo-x",
             "location": {"type": "gcs", "path": "gs://b/r/2024/r_2024.parquet"}},
            _registry_entry("incubante", "ambiente", stage="incubating"),
        ]}
        cat = build_catalog(registry)
        assert cat["updated_at"] == "2026-08-08"
        assert cat["total"] == 2
        assert cat["published"] == 1
        assert cat["incubating"] == 1

        d = next(x for x in cat["datasets"] if x["slug"] == "rifiuti_urbani")
        assert d["url_slug"] == "rifiuti-urbani"
        assert d["category"] == "ambiente"
        assert d["stage"] == "published"
        assert d["source"]
        assert "–" in d["years"]
        assert d["registry_source"] == "repo-x"
        assert d["location"]["path"].startswith("gs://")

        d2 = next(x for x in cat["datasets"] if x["slug"] == "incubante")
        assert d2["registry_source"] == ""

    def test_description_dalla_pagina_se_acb_non_la_ha(self, tmp_path, monkeypatch):
        """ACB non pubblica `description`: si usa quella del frontmatter di pagina."""
        import src.data._registry as mod

        monkeypatch.setattr(mod, "PAGES_DIR", str(tmp_path))
        monkeypatch.setattr(mod, "_PAGE_DESCRIPTIONS", {})
        (tmp_path / "demo.md").write_text(
            '---\ntitle: Demo\ndescription: "Testo editoriale della pagina"\n---\n',
            encoding="utf-8",
        )
        entry = _registry_entry("demo", "ambiente")
        entry.pop("description", None)
        cat = build_catalog({"updated_at": "t", "datasets": [entry]})
        assert cat["datasets"][0]["description"] == "Testo editoriale della pagina"

    def test_description_assente_ovunque_resta_vuota(self, tmp_path, monkeypatch):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "PAGES_DIR", str(tmp_path))
        monkeypatch.setattr(mod, "_PAGE_DESCRIPTIONS", {})
        entry = _registry_entry("nessuna_pagina", "ambiente")
        entry.pop("description", None)
        cat = build_catalog({"updated_at": "t", "datasets": [entry]})
        assert cat["datasets"][0]["description"] == ""

    def test_catalog_exposes_columns(self):
        registry = {"updated_at": "2026-08-08", "datasets": [{
            **_registry_entry("ds_cols", "ambiente"),
            "columns": [
                {"name": "anno", "type": "INTEGER", "role": "dimension",
                 "semantic_type": "year", "description": "Anno"},
                {"name": "valore", "type": "DOUBLE", "role": "metric",
                 "semantic_type": "", "description": ""},
            ],
        }]}
        cat = build_catalog(registry)
        d = cat["datasets"][0]
        assert d["period"] == {"start": 2020, "end": 2024}
        assert d["columns"][0] == {
            "name": "anno", "type": "INTEGER", "role": "dimension",
            "semantic_type": "year", "description": "Anno",
        }
        assert d["columns"][1]["semantic_type"] == ""
        assert d["columns"][1]["description"] == ""

    def test_published_years_multi_file_e_single_file(self):
        """Additivo: multi-file → partitions, single-file → period."""
        registry = {"updated_at": "t", "datasets": [
            {**_registry_entry("multi", "ambiente"),
             "location": {"type": "gcs", "path": "gs://b/multi", "multi_file": True},
             "partitions": {"2022": 1, "2023": 2}},
            {**_registry_entry("single", "ambiente"),
             "location": {"type": "gcs", "path": "gs://b/single", "multi_file": False},
             "partitions": {"2026": 1},
             "period": {"start": 2004, "end": 2006}},
        ]}
        cat = build_catalog(registry)
        by_slug = {d["slug"]: d for d in cat["datasets"]}
        assert by_slug["multi"]["published_years"] == [2022, 2023]
        assert by_slug["single"]["published_years"] == [2004, 2005, 2006]

    def test_published_years_ignora_partizioni_legislatura(self):
        """camera_relatori è partizionato 16-19: non sono anni."""
        registry = {"updated_at": "t", "datasets": [{
            **_registry_entry("relatori", "politica"),
            "location": {"type": "gcs", "path": "gs://b/relatori", "multi_file": True},
            "partitions": {"16": 1, "17": 2, "19": 3},
            "period": {"start": 2008, "end": 2010},
        }]}
        cat = build_catalog(registry)
        assert cat["datasets"][0]["published_years"] == [2008, 2009, 2010]


class TestPublishedLocale:
    """DE#338: `published` = pagina curata o scheda in DE, senza rileggere ACB.

    ACB deriva il suo `published` dal manifest editoriale DE: rileggerlo era un
    giro DE → ACB → DE. Un valore ACB mancante, vero o falso non deve cambiare
    nulla; contano solo i due booleani locali.
    """

    @staticmethod
    def _catalog(monkeypatch, entries, pages=(), cards=(), analyses=None):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "has_explorer_page", lambda url: url in set(pages))
        monkeypatch.setattr(
            mod, "local_cards", lambda: {s: {"title": "", "description": ""} for s in cards}
        )
        registry = {"datasets": entries}
        if analyses is not None:
            registry["analyses_by_dataset"] = analyses
        cat = mod.build_catalog(registry)
        return cat, {d["slug"]: d for d in cat["datasets"]}

    def test_acb_true_senza_superficie_locale_non_pubblica(self, monkeypatch):
        """ACB discordante (true) senza pagina né scheda: non pubblicato."""
        cat, by_slug = self._catalog(
            monkeypatch,
            [{**_registry_entry("x", "appalti", stage="published"), "published": True}],
            analyses={"x": ["x-analisi"]},
        )
        assert by_slug["x"]["published"] is False
        assert by_slug["x"]["page_url"] is None
        assert cat["published"] == 0
        assert cat["incubating"] == 1

    def test_acb_false_con_pagina_pubblica(self, monkeypatch):
        """ACB discordante (false) ma pagina curata presente: pubblicato."""
        _, by_slug = self._catalog(
            monkeypatch,
            [{**_registry_entry("x", "appalti", stage="incubating"), "published": False}],
            pages={"x"},
        )
        assert by_slug["x"]["published"] is True
        assert by_slug["x"]["page_url"] == "/dataset/x"

    def test_acb_false_con_scheda_pubblica(self, monkeypatch):
        _, by_slug = self._catalog(
            monkeypatch,
            [{**_registry_entry("x", "appalti"), "published": False}],
            cards={"x"},
        )
        assert by_slug["x"]["published"] is True
        assert by_slug["x"]["page_url"] == "/schede/x"

    def test_acb_mancante_decidono_i_booleani_locali(self, monkeypatch):
        """Campo `published` assente in ACB: niente fallback su stage/analyses."""
        entries = [
            _registry_entry("pagina", "appalti", stage="incubating"),
            _registry_entry("scheda", "appalti", stage="incubating"),
            _registry_entry("stage_solo", "appalti", stage="published"),
            _registry_entry("analisi_sola", "appalti", stage="incubating"),
        ]
        assert all("published" not in e for e in entries)
        cat, by_slug = self._catalog(
            monkeypatch,
            entries,
            pages={"pagina"},
            cards={"scheda"},
            analyses={"analisi_sola": ["analisi"]},
        )
        assert by_slug["pagina"]["published"] is True
        assert by_slug["scheda"]["published"] is True
        assert by_slug["stage_solo"]["published"] is False
        assert by_slug["analisi_sola"]["published"] is False
        assert cat["published"] == 2

    def test_valore_acb_non_booleano_ignorato(self, monkeypatch):
        """Valori ACB anomali (stringa, None) non incidono."""
        _, by_slug = self._catalog(
            monkeypatch,
            [
                {**_registry_entry("a", "appalti"), "published": "false"},
                {**_registry_entry("b", "appalti"), "published": None},
            ],
            pages={"b"},
        )
        assert by_slug["a"]["published"] is False
        assert by_slug["b"]["published"] is True

    def test_coerenza_published_has_page_has_card_page_url(self, monkeypatch):
        """Tutte le combinazioni pagina/scheda × valore ACB (true/false/assente)."""
        entries, expected = [], {}
        for page in (False, True):
            for card in (False, True):
                for acb in (True, False, None):
                    slug = f"p{int(page)}_c{int(card)}_{acb}".lower()
                    entry = _registry_entry(slug, "appalti")
                    if acb is not None:
                        entry["published"] = acb
                    entries.append(entry)
                    expected[slug] = (page, card)
        pages = {resolve_url_slug(s) for s, (p, _) in expected.items() if p}
        cards = {s for s, (_, c) in expected.items() if c}
        cat, by_slug = self._catalog(monkeypatch, entries, pages=pages, cards=cards)
        for slug, (page, card) in expected.items():
            d = by_slug[slug]
            url = resolve_url_slug(slug)
            assert d["has_page"] is page, slug
            assert d["has_card"] is card, slug
            assert d["published"] is (page or card), slug
            assert (d["page_url"] is not None) is d["published"], slug
            if page:
                # La pagina curata ha la precedenza sulla scheda per il link.
                assert d["page_url"] == f"/dataset/{url}", slug
            elif card:
                assert d["page_url"] == f"/schede/{url}", slug
        assert cat["published"] == sum(p or c for p, c in expected.values())
        assert cat["incubating"] == cat["total"] - cat["published"]


class TestPublishedEquivalenzaManifest:
    """Sui file reali: la derivazione locale coincide con quella di ACB.

    ACB calcola `published` da `pages[].datasets` e `cards[].dataset` del
    manifest editoriale (catalog/editorial-manifest.json). Se ogni pagina del
    manifest corrisponde a `has_explorer_page(to_url_slug(dataset))` e le
    schede coincidono con `local_cards()`, i due insiemi sono identici e
    togliere la rilettura di ACB non cambia i numeri. Solo filesystem.
    """

    @staticmethod
    def _manifest():
        import json

        path = os.path.join(os.path.dirname(THEMES_CONFIG_PATH), "editorial-manifest.json")
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)

    def test_pagine_del_manifest_risolte_localmente(self):
        from src.data._registry import has_explorer_page

        for page in self._manifest()["pages"]:
            for dataset in page["datasets"]:
                url = resolve_url_slug(dataset)
                assert url == page["url_slug"], (dataset, page["url_slug"])
                assert has_explorer_page(url), dataset

    def test_schede_del_manifest_coincidono_con_local_cards(self):
        from src.data._registry import local_cards

        manifest_cards = {card["dataset"] for card in self._manifest()["cards"]}
        assert manifest_cards == set(local_cards())

    def test_insieme_pubblicato_identico(self):
        manifest = self._manifest()
        acb_view = {d for p in manifest["pages"] for d in p["datasets"]}
        acb_view |= {card["dataset"] for card in manifest["cards"]}
        assert "fuori_manifest_zz" not in acb_view
        slugs = sorted(acb_view) + ["fuori_manifest_zz"]
        registry = {"datasets": [
            {**_registry_entry(s, "appalti"), "published": s == "fuori_manifest_zz"} for s in slugs
        ]}
        cat = build_catalog(registry)
        assert {d["slug"] for d in cat["datasets"] if d["published"]} == acb_view


class TestSchedaPubblicata:
    """Una scheda in catalog/cards/*/*.yml è una superficie pubblica esplicita."""

    def test_scheda_locale_marca_published(self, monkeypatch):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "local_cards", lambda: {"x": {"title": "Titolo editoriale", "description": ""}})
        registry = {"datasets": [_registry_entry("x", "appalti", stage="incubating")]}
        cat = mod.build_catalog(registry)
        assert cat["datasets"][0]["published"] is True
        assert cat["published"] == 1

    def test_campo_v8_false_senza_scheda(self, monkeypatch):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "local_cards", lambda: {})
        registry = {
            "datasets": [{**_registry_entry("x", "appalti", stage="published"), "published": False}]
        }
        cat = mod.build_catalog(registry)
        assert cat["datasets"][0]["published"] is False


class TestSuperficiPubbliche:
    """Pagina curata e scheda sono due superfici; il link deve seguire quella."""

    def test_page_url_e_superfici(self, monkeypatch):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "has_explorer_page", lambda url: url == "pagina")
        monkeypatch.setattr(mod, "local_cards", lambda: {"scheda": {"title": "Scheda editoriale", "description": "Descrizione scheda"}})
        registry = {
            "datasets": [
                _registry_entry("pagina", "appalti"),
                _registry_entry("scheda", "appalti", stage="incubating"),
                _registry_entry("nessuna", "appalti", stage="incubating"),
            ]
        }
        cat = mod.build_catalog(registry)
        by_slug = {d["url_slug"]: d for d in cat["datasets"]}
        assert by_slug["pagina"]["page_url"] == "/dataset/pagina"
        assert by_slug["scheda"]["page_url"] == "/schede/scheda"
        assert by_slug["nessuna"]["page_url"] is None
        assert by_slug["scheda"]["published"] is True
        assert by_slug["scheda"]["name"] == "Scheda editoriale"
        assert by_slug["scheda"]["description"] == "Descrizione scheda"

    def test_tema_include_dataset_con_scheda(self, monkeypatch):
        import src.data._registry as mod

        monkeypatch.setattr(mod, "local_cards", lambda: {"senza_pagina": {"title": "", "description": ""}})
        registry = {"datasets": [_registry_entry("senza_pagina", "ambiente")]}
        themes = mod.build_themes(registry, page_exists=lambda url: False)
        ta = next(t for t in themes if t["slug"] == "territorio-ambiente")
        assert "senza-pagina" in ta["datasets"]
