"""Test per scripts/editorial_coverage.py — richieste di copertura editoriale (#372).

Tutto senza rete: catalogo, baseline e issue vengono da
``tests/fixtures/editorial-coverage/``; il percorso di pubblicazione usa solo
client finti, nessuna POST reale. Copre F01–F10 della issue.
"""

from __future__ import annotations

import copy
import json
import re
from datetime import datetime, timezone
from pathlib import Path

import pytest
import yaml
from scripts import editorial_coverage as ec

ROOT = Path(__file__).resolve().parents[1]
FIXTURES = ROOT / "tests/fixtures/editorial-coverage"
WORKFLOW = ROOT / ".github/workflows/editorial-coverage.yml"
BASELINE = ROOT / "docs/editorial-coverage-baseline.json"
NOW = datetime(2026, 12, 15, 10, 0, tzinfo=timezone.utc)
SHA = "d01a72577fb32d5855472eabd3526c7911a782c8"
COMMIT = "e92c1f00028a0024bdff3ffd587c609978b792f4"
API = "https://api.github.com"
# Copia del pattern di ACB (agent-context-builder/src/agent_context_builder/github.py:17).
ACB_PATTERN = re.compile(r"^follow-up:.*pagina e tema per", re.IGNORECASE)


def load(name):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.fixture
def catalog():
    return load("catalog.json")


@pytest.fixture
def baseline():
    return load("baseline.json")


@pytest.fixture
def issues():
    return load("issues.json")


def run_detect(catalog, baseline, **kw):
    args = {"now": NOW, "acb_sha_before": SHA, "acb_sha_after": SHA, "source_commit": "e92c1f0"}
    args.update(kw)
    return ec.detect(catalog, baseline, **args)


def run_plan(catalog, baseline, issues, **kw):
    return ec.plan(run_detect(catalog, baseline), issues, **kw)


def dataset(slug, **over):
    url = over.pop("url_slug", slug.replace("_", "-"))
    entry = {
        "slug": slug, "url_slug": url, "name": slug, "category": "economia", "registry_source": "repo-a",
        "published": False, "has_page": False, "has_card": False, "page_url": None,
        "source": "Fonte", "source_id": "fonte", "theme_name": "Economia", "years": "2020–2024",
    }
    entry.update(over)
    if entry["has_page"]:
        entry["page_url"] = f"/dataset/{url}"
    elif entry["has_card"]:
        entry["page_url"] = f"/schede/{url}"
    return entry


def baseline_entry(entry):
    return {k: entry[k] for k in ec.BASELINE_FIELDS}


def created_issue(item, number):
    return {"number": number, "title": item["title"], "body": item["body"], "state": "open", "state_reason": None}


# ── 1. Classi e precedenza (F01, F06) ────────────────────────────────────────


def test_classes_of_the_fixture(catalog, baseline):
    findings = run_detect(catalog, baseline)
    assert findings["status"] == "ok", findings["errors"]
    classes = findings["classes"]
    assert classes["E"] == ["omega_gone"]
    assert classes["D"] == ["delta_regressed"]
    assert classes["covered"] == ["alpha_covered"]
    assert classes["B"] == ["eps_new", "eta_promoted", "iota_x", "kappa_vuota", "lambda_marker", "mu_notplanned",
                            "theta_storico", "zeta_new_card"]
    assert classes["A"] == ["nu_unpublished"]
    assert classes["C"] == ["beta_backlog", "gamma_card_backlog"]


def test_every_slug_has_exactly_one_class(catalog, baseline):
    classes = run_detect(catalog, baseline)["classes"]
    every = [slug for slugs in classes.values() for slug in slugs]
    universe = {d["slug"] for d in catalog["datasets"]} | {d["slug"] for d in baseline["datasets"]}
    assert sorted(every) == sorted(universe)
    assert len(every) == len(set(every))


def test_regression_wins_over_published_without_page():
    cur = dataset("x", published=True, has_card=True)
    base = baseline_entry(dataset("x", published=True, has_page=True))
    assert ec.classify(cur, base) == "D"


@pytest.mark.parametrize(
    ("current", "base", "expected"),
    [
        (None, {"has_page": False}, "E"),
        ({"has_page": True, "has_card": False, "published": True}, None, "covered"),
        ({"has_page": False, "has_card": True, "published": True}, None, "B"),
        ({"has_page": False, "has_card": True, "published": True},
         {"has_page": False, "has_card": True, "published": True}, "C"),
        ({"has_page": False, "has_card": True, "published": True},
         {"has_page": False, "has_card": False, "published": False}, "B"),
        ({"has_page": False, "has_card": False, "published": False}, None, "A"),
        ({"has_page": False, "has_card": True, "published": False}, None, "new_not_candidate"),
        ({"has_page": False, "has_card": False, "published": False},
         {"has_page": False, "has_card": True, "published": True}, "C"),
    ],
)
def test_class_table(current, base, expected):
    assert ec.classify(current, base) == expected


def test_regression_repeats_until_baseline_changes(catalog, baseline, issues):
    # Limite dichiarato: senza stato precedente la regressione ricompare a ogni run.
    first = run_plan(catalog, baseline, issues)
    second = run_plan(catalog, baseline, issues)
    assert first["warnings"]["regressions"] == second["warnings"]["regressions"] == ["delta_regressed"]
    assert "delta_regressed" not in [i["slug"] for i in first["items"]]


def test_rename_shows_as_gone_plus_new(baseline, issues):
    renamed = [dataset("nuovo_nome")]
    base = copy.deepcopy(baseline)
    base["datasets"] = [baseline_entry(dataset("vecchio_nome"))]
    cat = {"updated_at": "2026-12-15T09:00:00", "datasets": renamed}
    findings = run_detect(cat, base)
    assert findings["classes"]["E"] == ["vecchio_nome"]
    assert findings["classes"]["A"] == ["nuovo_nome"]


# ── 1b. Classe A: solo riepilogo, mai richieste automatiche ──────────────────


NO_ISSUES = {"complete": True, "issues": []}


def one_dataset(baseline, **over):
    """Catalogo con `nuovo` fuori baseline e un dataset storico già coperto."""
    old = dataset("storico", published=True, has_page=True)
    base = {**copy.deepcopy(baseline), "datasets": [baseline_entry(old)]}
    return {"updated_at": "2026-12-15T09:00:00", "datasets": [dataset("nuovo", **over), old]}, base


def test_new_unpublished_dataset_is_only_in_the_summary(baseline):
    cat, base = one_dataset(baseline)
    plan = run_plan(cat, base, NO_ISSUES)
    assert plan["status"] == "ok"
    assert plan["items"] == [] and plan["deferred"] == []
    assert plan["totals"]["class_A"] == 1
    assert plan["warnings"]["new_unpublished"] == ["nuovo"]
    summary = ec.render_summary(plan)
    assert "**Nuovi, non ancora pubblicati** (1, nessuna richiesta automatica): `nuovo`" in summary
    assert "**Richieste pianificate** (0, tetto 5):" in summary
    assert ec.publish(plan)["items"] == []


@pytest.mark.parametrize("in_baseline", [False, True])
def test_publication_without_page_moves_to_b_and_plans_one_request(baseline, in_baseline):
    cat, base = one_dataset(baseline, published=True, has_card=True)
    if in_baseline:
        base["datasets"] = [baseline_entry(dataset("nuovo"))] + base["datasets"]
    plan = run_plan(cat, base, NO_ISSUES)
    assert [(i["slug"], i["kind"], i["origin"]) for i in plan["items"]] == [("nuovo", "B", "auto")]
    assert "non ancora pubblicati" not in ec.render_summary(plan)


def test_publication_with_page_is_covered(baseline):
    cat, base = one_dataset(baseline, published=True, has_page=True)
    findings = run_detect(cat, base)
    assert "nuovo" in findings["classes"]["covered"]
    assert ec.plan(findings, NO_ISSUES)["items"] == []


def test_include_slugs_can_still_raise_a_class_a_dataset(baseline):
    cat, base = one_dataset(baseline)
    plan = run_plan(cat, base, NO_ISSUES, include_slugs="nuovo")
    assert [(i["slug"], i["kind"], i["origin"]) for i in plan["items"]] == [("nuovo", "A", "include")]
    assert "sollevato a mano con `include_slugs`" in plan["items"][0]["body"]
    # Il percorso proposto è quello che i lettori accettano (DE#390).
    assert "(`catalog/cards/repo-a/nuovo.yml`, `docs/dataset-card.md`)" in plan["items"][0]["body"]
    # la deduplica vale anche per l'eccezione manuale
    listing = {"complete": True, "issues": [created_issue(plan["items"][0], 700)]}
    again = run_plan(cat, base, listing, include_slugs="nuovo")
    assert again["items"] == [] and again["already_requested"][0]["slug"] == "nuovo"


def test_class_a_from_include_slugs_passes_validation_and_publish_dry_run(baseline):
    cat, base = one_dataset(baseline)
    plan = run_plan(cat, base, NO_ISSUES, include_slugs="nuovo")
    assert ec.validate_plan_items(plan["items"]) == []
    client = FakeClient()
    results = ec.publish(plan, client=client, repo="o/r")
    assert results["mode"] == "dry-run" and results["status"] == "ok"
    assert [(r["slug"], r["outcome"]) for r in results["items"]] == [("nuovo", "planned")]
    assert client.calls == []


def test_summary_marks_class_a_slugs_selected_by_hand(baseline):
    cat, base = one_dataset(baseline)
    cat["datasets"].append(dataset("nuovo_bis"))
    summary = ec.render_summary(run_plan(cat, base, NO_ISSUES, include_slugs="nuovo"))
    assert ("**Nuovi, non ancora pubblicati** (2, nessuna richiesta automatica): "
            "`nuovo` (selezionato a mano con `include_slugs`), `nuovo_bis`\n") in summary


@pytest.mark.parametrize("origin", ["auto", None, ""])
def test_class_a_item_without_include_origin_is_refused_before_any_call(baseline, origin):
    assert ec.CANDIDATE_CLASSES == ("B",)
    cat, base = one_dataset(baseline)
    plan = run_plan(cat, base, NO_ISSUES, include_slugs="nuovo")
    plan["items"][0]["origin"] = origin
    client = FakeClient()
    for apply in (False, True):
        results = ec.publish(plan, client=client, repo="o/r", apply=apply, aliases={})
        assert results["status"] == "blocked"
        assert "ammesso solo con `include_slugs`" in json.dumps(results, ensure_ascii=False)
    assert client.calls == []


def test_cli_include_slugs_class_a_dry_run(tmp_path, catalog, baseline, issues):
    # Stessa sequenza del workflow: detect → plan → publish → check.
    for name, doc in (("catalog", catalog), ("baseline", baseline), ("issues", issues)):
        (tmp_path / f"{name}.json").write_text(json.dumps(doc), encoding="utf-8")
    p = lambda name: str(tmp_path / name)  # noqa: E731
    assert ec.main(["detect", "--catalog", p("catalog.json"), "--baseline", p("baseline.json"), "--out",
                    p("findings.json"), "--acb-sha-before", SHA, "--acb-sha-after", SHA,
                    "--now", "2026-12-15T10:00:00Z"]) == 0
    assert ec.main(["plan", "--findings", p("findings.json"), "--issues", p("issues.json"), "--include-slugs",
                    "nu_unpublished", "--out", p("plan.json"), "--summary", p("summary.md")]) == 0
    assert ec.main(["publish", "--plan", p("plan.json"), "--results", p("results.json")]) == 0
    assert ec.main(["check", "--plan", p("plan.json"), "--results", p("results.json")]) == 0
    results = json.loads((tmp_path / "results.json").read_text(encoding="utf-8"))
    assert results["mode"] == "dry-run" and results["status"] == "ok"
    assert "nu_unpublished" in [r["slug"] for r in results["items"]]


def test_unresolved_reference_similar_to_class_a_is_only_reported(baseline):
    cat, base = one_dataset(baseline, url_slug="altro-nome")
    listing = {"complete": True, "issues": [{"number": 1, "title": "follow-up: pagina e tema per altro_nome", "body": "",
                                             "state": "closed", "state_reason": "completed"}]}
    plan = run_plan(cat, base, listing)
    assert plan["status"] == "ok" and plan["items"] == []
    assert {"ref": "altro_nome", "slug": "nuovo"} in plan["warnings"]["unresolved_similar"]
    # se viene sollevato a mano, l'ambiguità torna a bloccare
    assert run_plan(cat, base, listing, include_slugs="nuovo")["status"] == "blocked"


# ── 2. Identità e alias (F02) ────────────────────────────────────────────────


def test_historical_title_with_hyphen_resolves_through_url_slug(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues)
    already = {a["slug"]: a["issues"] for a in plan["already_requested"]}
    assert already["theta_storico"][0]["number"] == 77
    assert already["theta_storico"][0]["via"] == "titolo"


def test_unresolved_reference_is_reported_not_guessed(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues)
    assert {r["ref"] for r in plan["unresolved_refs"]} == {"vecchio-slug-sparito"}


def test_ambiguous_alias_blocks(catalog, baseline):
    base = copy.deepcopy(baseline)
    # Uno slug uscito dal catalogo con lo stesso url_slug di un dataset corrente.
    base["datasets"] = sorted(
        [e for e in base["datasets"] if e["slug"] != "omega_gone"]
        + [{"slug": "omega_gone", "url_slug": "eps-new", "registry_source": "repo-a",
            "published": False, "has_page": False, "has_card": False}],
        key=lambda e: e["slug"],
    )
    findings = run_detect(catalog, base)
    assert findings["status"] == "blocked"
    assert any("ambiguo" in e for e in findings["errors"])


def test_unresolved_reference_similar_to_candidate_blocks(catalog, baseline, issues):
    cat = copy.deepcopy(catalog)
    for d in cat["datasets"]:
        if d["slug"] == "eps_new":
            d["url_slug"] = "eps-nuovo"
            d["page_url"] = "/schede/eps-nuovo"
    extra = copy.deepcopy(issues)
    extra["issues"].append({"number": 400, "title": "follow-up: pagina e tema per eps-new", "body": "",
                            "state": "closed", "state_reason": "completed"})
    plan = run_plan(cat, baseline, extra)
    assert plan["status"] == "blocked"
    assert plan["items"] == []
    assert any("eps-new" in e and "eps_new" in e for e in plan["errors"])


def test_unresolved_reference_similar_to_non_candidate_is_only_reported(catalog, baseline, issues):
    cat = copy.deepcopy(catalog)
    for d in cat["datasets"]:
        if d["slug"] == "alpha_covered":
            d["url_slug"] = "alpha"
            d["page_url"] = "/dataset/alpha"
    extra = copy.deepcopy(issues)
    extra["issues"].append({"number": 401, "title": "follow-up: pagina e tema per alpha-covered", "body": "",
                            "state": "closed", "state_reason": "completed"})
    base = copy.deepcopy(baseline)
    for e in base["datasets"]:
        if e["slug"] == "alpha_covered":
            e["url_slug"] = "alpha"
    plan = run_plan(cat, base, extra)
    assert plan["status"] == "ok"
    assert {"ref": "alpha-covered", "slug": "alpha_covered"} in plan["warnings"]["unresolved_similar"]


# ── 3. Qualità degli input (F04, F09, F10) ───────────────────────────────────


def mutate(catalog, slug, **over):
    cat = copy.deepcopy(catalog)
    for d in cat["datasets"]:
        if d["slug"] == slug:
            d.update(over)
    return cat


@pytest.mark.parametrize(
    "broken",
    [
        lambda c: mutate(c, "eps_new", has_page="no"),
        lambda c: mutate(c, "eps_new", page_url="/dataset/eps-new"),
        lambda c: {**c, "datasets": c["datasets"] + [copy.deepcopy(c["datasets"][0])]},
        lambda c: mutate(c, "eps_new", url_slug="beta-backlog"),
        lambda c: {**c, "datasets": [{k: v for k, v in d.items() if k != "registry_source"} for d in c["datasets"]]},
        lambda c: {**c, "datasets": []},
        lambda c: {"error": "file mancante"},
        lambda c: {**c, "updated_at": "2026-12-12T00:00:00"},
        lambda c: {**c, "updated_at": ""},
        lambda c: {**c, "updated_at": "ieri"},
        lambda c: {**c, "datasets": c["datasets"][:2]},
    ],
    ids=["tipo", "page_url", "slug-duplicato", "url-duplicato", "campo-mancante", "vuoto", "assente",
         "vecchio", "senza-data", "data-illeggibile", "incompleto"],
)
def test_invalid_catalog_blocks_everything(broken, catalog, baseline, issues):
    findings = run_detect(broken(catalog), baseline)
    assert findings["status"] == "blocked"
    assert findings["errors"]
    plan = ec.plan(findings, issues)
    assert plan["status"] == "blocked" and plan["items"] == []
    assert ec.publish(plan)["status"] == "blocked"


def test_freshness_limit_is_48_hours(catalog, baseline):
    ok = run_detect({**catalog, "updated_at": "2026-12-13T10:30:00"}, baseline)
    late = run_detect({**catalog, "updated_at": "2026-12-13T09:59:00"}, baseline)
    assert ok["status"] == "ok"
    assert late["status"] == "blocked" and "vecchio" in late["errors"][0]


@pytest.mark.parametrize(("before", "after"), [("", SHA), (SHA, ""), (SHA, "0" * 40)])
def test_acb_context_sha_missing_or_changed_blocks(catalog, baseline, before, after):
    findings = run_detect(catalog, baseline, acb_sha_before=before, acb_sha_after=after)
    assert findings["status"] == "blocked"


@pytest.mark.parametrize(
    "broken",
    [
        lambda b: {**b, "schema_version": 2},
        lambda b: {**b, "datasets": list(reversed(b["datasets"]))},
        lambda b: {**b, "datasets": b["datasets"] + [b["datasets"][-1]]},
        lambda b: {**b, "frozen_at": ""},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "extra": 1}] + b["datasets"][1:]},
    ],
    ids=["schema", "ordine", "duplicato", "frozen_at", "campi"],
)
def test_invalid_baseline_blocks(broken, catalog, baseline):
    assert run_detect(catalog, broken(baseline))["status"] == "blocked"


def test_incomplete_issue_listing_blocks(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, {**issues, "complete": False})
    assert plan["status"] == "blocked" and plan["items"] == []


def test_missing_slugs_and_repo_deltas_are_reported(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues)
    assert plan["warnings"]["missing_from_catalog"] == ["omega_gone"]
    deltas = {d["registry_source"]: d for d in plan["warnings"]["repo_deltas"]}
    assert deltas["repo-b"] == {"registry_source": "repo-b", "baseline": 0, "current": 8, "delta": 8}
    summary = ec.render_summary(plan)
    assert "omega_gone" in summary and "repo-b 0→8" in summary


# ── 4. Deduplica (F07) ───────────────────────────────────────────────────────


def test_dedup_against_every_historical_form(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues)
    already = {a["slug"]: [(r["number"], r["via"]) for r in a["issues"]] for a in plan["already_requested"]}
    assert already == {
        "theta_storico": [(77, "titolo")],
        "iota_x": [(120, "checklist")],       # checklist selezionata
        "kappa_vuota": [(120, "checklist")],  # checklist non selezionata
        "mu_notplanned": [(200, "titolo")],
        "lambda_marker": [(300, "marcatore"), (300, "titolo")],
    }
    assert [i["slug"] for i in plan["items"]] == ["eps_new", "eta_promoted", "zeta_new_card"]


def test_checklist_outside_followup_issues_is_ignored(catalog, baseline, issues):
    # #338 ha una checklist con `eps_new` ma non è una richiesta di copertura.
    plan = run_plan(catalog, baseline, issues)
    assert "eps_new" in [i["slug"] for i in plan["items"]]


@pytest.mark.parametrize("mark", ["[ ]", "[x]", "[X]"])
def test_checklist_marks(mark):
    issue = {"number": 1, "title": "follow-up: pagina e tema per 3 nuovi dataset",
             "body": f"- {mark} foo_bar: aggiungere tema\n", "state": "closed"}
    assert ec.issue_refs(issue) == [("foo_bar", "checklist")]


def test_closed_issue_is_never_reopened_and_backlog_is_listed(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues)
    assert "beta_backlog" not in [i["slug"] for i in plan["items"]]
    closed = {c["slug"] for c in plan["closed_not_covered"]}
    assert {"beta_backlog", "mu_notplanned", "theta_storico"} <= closed


# ── 5. Limite operativo (F05) ────────────────────────────────────────────────


def many_new(n, baseline):
    """n dataset nuovi con sola scheda (classe B), più `riempitivo` nel backlog della baseline."""
    cat = {"updated_at": "2026-12-15T09:00:00",
           "datasets": [dataset(f"nuovo_{i:02d}", published=True, has_card=True) for i in range(n)] + [dataset("riempitivo")]}
    base = copy.deepcopy(baseline)
    base["datasets"] = [baseline_entry(dataset("riempitivo"))]
    return cat, base


def test_cap_is_five_ordered_by_slug(baseline):
    cat, base = many_new(7, baseline)
    plan = ec.plan(run_detect(cat, base), {"complete": True, "issues": []})
    assert [i["slug"] for i in plan["items"]] == [f"nuovo_{i:02d}" for i in range(5)]
    assert [d["slug"] for d in plan["deferred"]] == ["nuovo_05", "nuovo_06"]


def test_cap_cannot_be_raised(baseline):
    cat, base = many_new(7, baseline)
    plan = ec.plan(run_detect(cat, base), {"complete": True, "issues": []}, cap=50)
    assert plan["cap"] == 5 and len(plan["items"]) == 5
    assert len(ec.plan(run_detect(cat, base), {"complete": True, "issues": []}, cap=2)["items"]) == 2


def test_include_slugs_respects_dedup_and_cap(catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues, include_slugs="gamma_card_backlog,beta_backlog")
    slugs = [i["slug"] for i in plan["items"]]
    assert "gamma_card_backlog" in slugs        # backlog sollevato a mano
    assert "beta_backlog" not in slugs           # ha già una issue chiusa (#210)
    assert len(slugs) <= 5
    gamma = next(i for i in plan["items"] if i["slug"] == "gamma_card_backlog")
    assert gamma["origin"] == "include" and gamma["kind"] == "B"


def test_include_slugs_share_the_cap(baseline):
    cat, base = many_new(4, baseline)
    plan = ec.plan(run_detect(cat, base), {"complete": True, "issues": []}, include_slugs="riempitivo")
    assert len(plan["items"]) == 5 and plan["deferred"] == []
    cat, base = many_new(5, baseline)
    plan = ec.plan(run_detect(cat, base), {"complete": True, "issues": []}, include_slugs="riempitivo")
    assert len(plan["items"]) == 5 and [d["slug"] for d in plan["deferred"]] == ["riempitivo"]


@pytest.mark.parametrize(
    "include",
    ["a,b,c,d,e,f", "sconosciuto", "alpha_covered", "delta_regressed", "omega_gone"],
    ids=["troppi", "sconosciuto", "coperto", "regressione", "uscito"],
)
def test_invalid_include_slugs_block(include, catalog, baseline, issues):
    plan = run_plan(catalog, baseline, issues, include_slugs=include)
    assert plan["status"] == "blocked" and plan["items"] == []


# ── 6. Idempotenza e determinismo del piano (F08) ────────────────────────────


def test_plan_is_byte_identical_on_same_inputs(catalog, baseline, issues):
    first = ec.dump_json(run_plan(catalog, baseline, issues))
    second = ec.dump_json(run_plan(copy.deepcopy(catalog), copy.deepcopy(baseline), copy.deepcopy(issues)))
    assert first == second


def test_deferred_candidates_come_next_without_duplicates(baseline):
    cat, base = many_new(7, baseline)
    findings = run_detect(cat, base)
    listing = {"complete": True, "issues": []}
    first = ec.plan(findings, listing)
    assert len(first["items"]) == 5 and len(first["deferred"]) == 2

    listing["issues"] += [created_issue(item, 1000 + n) for n, item in enumerate(first["items"])]
    second = ec.plan(findings, listing)
    assert [i["slug"] for i in second["items"]] == ["nuovo_05", "nuovo_06"]
    assert second["deferred"] == []
    assert not {i["slug"] for i in second["items"]} & {i["slug"] for i in first["items"]}

    listing["issues"] += [created_issue(item, 2000 + n) for n, item in enumerate(second["items"])]
    third = ec.plan(findings, listing)
    assert third["items"] == [] and third["deferred"] == []


def test_backlog_never_opens_with_fresh_baseline(catalog, issues):
    base = ec.freeze_baseline(catalog, now=NOW, acb_sha=SHA, source_commit=COMMIT)
    plan = run_plan(catalog, base, issues)
    assert plan["status"] == "ok"
    assert plan["items"] == [] and plan["deferred"] == []


# ── 7. Pubblicazione con client finti (F03) ──────────────────────────────────


class FakeClient:
    """Finto GitHub: issue in memoria, comportamenti di errore programmabili."""

    def __init__(self, issues=(), *, label=True, post=None, pages=None):
        self.issues = [dict(i) for i in issues]
        self.label = label
        self.post = list(post or [])
        self.pages = pages
        self.calls = []

    def request(self, method, url, payload=None):
        self.calls.append((method, url))
        if method == "GET" and url.endswith("/repos/o/r"):
            return ec.Response(200, {}, {"id": 42})
        if method == "GET" and url.endswith("/labels/curation"):
            return ec.Response(200 if self.label else 404, {}, {})
        if method == "GET" and re.search(r"/issues/\d+$", url):
            number = int(url.rsplit("/", 1)[1])
            found = next((i for i in self.issues if i["number"] == number), None)
            return ec.Response(200 if found else 404, {}, found)
        if method == "GET":  # lista delle issue, eventualmente per pagine programmate
            if self.pages:
                return self.pages.pop(0)
            return ec.Response(200, {}, list(self.issues))
        if method == "POST":
            behaviour = self.post.pop(0) if self.post else "ok"
            number = 900 + len(self.issues)
            if behaviour in ("timeout", "timeout_after_create"):
                if behaviour == "timeout_after_create":
                    self.issues.append({"number": number, **payload, "state": "open", "state_reason": None})
                raise ec.AmbiguousOutcome("timeout")
            if behaviour == "500":
                return ec.Response(502, {}, None)
            if behaviour == "201_no_number":
                return ec.Response(201, {}, {})
            if behaviour == "422":
                return ec.Response(422, {}, {"message": "Validation Failed"})
            self.issues.append({"number": number, **payload, "state": "open", "state_reason": None})
            return ec.Response(201, {}, {"number": number})
        raise AssertionError(f"chiamata inattesa {method} {url}")

    def posts(self):
        return [c for c in self.calls if c[0] == "POST"]


@pytest.fixture
def ready_plan(catalog, baseline, issues):
    findings = run_detect(catalog, baseline)
    return ec.plan(findings, issues), findings["aliases"], issues["issues"]


def test_dry_run_makes_no_calls(ready_plan):
    plan, _, _ = ready_plan
    client = FakeClient()
    results = ec.publish(plan, client=client, repo="o/r")
    assert results["mode"] == "dry-run" and results["status"] == "ok"
    assert client.calls == []
    assert {r["outcome"] for r in results["items"]} == {"planned"}


def test_apply_creates_each_item_once_with_verification(ready_plan):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing)
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert results["status"] == "ok"
    assert [r["outcome"] for r in results["items"]] == ["created"] * 3
    assert len(client.posts()) == 3
    # una rilettura completa della lista prima di ogni POST
    gets = [c for c in client.calls if c[0] == "GET" and "/issues?" in c[1]]
    assert len(gets) == 3
    # rilanciare lo stesso piano non crea doppioni
    again = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert [r["outcome"] for r in again["items"]] == ["skipped_existing"] * 3
    assert len(client.posts()) == 3


@pytest.mark.parametrize("behaviour", ["timeout", "timeout_after_create", "500", "201_no_number"])
def test_uncertain_outcome_stops_without_retry(ready_plan, behaviour):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing, post=[behaviour])
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert results["status"] == "uncertain"
    assert len(client.posts()) == 1
    assert [r["outcome"] for r in results["items"]] == ["uncertain", "not_attempted", "not_attempted"]


def test_resume_after_ambiguous_creation_does_not_duplicate(ready_plan):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing, post=["timeout_after_create"])
    ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert [r["outcome"] for r in results["items"]] == ["skipped_existing", "created", "created"]
    titles = [i["title"] for i in client.issues if i["number"] >= 900]
    assert len(titles) == len(set(titles)) == 3


def test_partial_publication_then_resume(ready_plan):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing, post=["ok", "422"])
    first = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert first["status"] == "failed"
    assert [r["outcome"] for r in first["items"]] == ["created", "failed", "not_attempted"]
    second = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert [r["outcome"] for r in second["items"]] == ["skipped_existing", "created", "created"]


def test_concurrent_creation_is_detected_before_post(ready_plan):
    plan, aliases, existing = ready_plan
    first = plan["items"][0]
    client = FakeClient(existing + [created_issue(first, 555)])
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert results["items"][0] == {"slug": first["slug"], "outcome": "skipped_existing", "issues": [555]}
    assert len(client.posts()) == 2


def test_incomplete_pagination_stops_before_any_post(ready_plan):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing, pages=[ec.Response(200, {"link": f'<{API}/repositories/42/issues?page=2>; rel="next"'}, []),
                                         ec.Response(502, {}, None)])
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert results["status"] == "failed" and client.posts() == []


def test_missing_label_stops_before_any_post(ready_plan):
    plan, aliases, existing = ready_plan
    client = FakeClient(existing, label=False)
    assert ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)["status"] == "failed"
    assert client.posts() == []


def test_plan_over_cap_is_refused(ready_plan):
    plan, aliases, existing = ready_plan
    forged = copy.deepcopy(plan)
    forged["items"] = forged["items"] * 2
    client = FakeClient(existing)
    assert ec.publish(forged, client=client, repo="o/r", apply=True, aliases=aliases)["status"] == "blocked"
    assert client.calls == []


def test_fetch_issues_follows_pagination_and_skips_prs():
    page1 = ec.Response(200, {"link": f'<{API}/repositories/42/issues?page=2>; rel="next", <{API}/repositories/42/issues?page=2>; rel="last"'},
                        [{"number": 1, "title": "a"}, {"number": 2, "title": "pr", "pull_request": {}}])
    page2 = ec.Response(200, {}, [{"number": 3, "title": "b"}])
    doc = ec.fetch_issues(FakeClient(pages=[page1, page2]), "o/r")
    assert doc["complete"] and doc["pages"] == 2
    assert [i["number"] for i in doc["issues"]] == [1, 3]


@pytest.mark.parametrize(
    "pages",
    [
        [ec.Response(500, {}, None)],
        [ec.Response(200, {}, {"message": "not a list"})],
        [ec.Response(200, {"link": f'<{API}/repos/o/r/issues?page=2>; rel="next"'}, [{"number": 1, "title": "a"}]),
         ec.Response(200, {}, [{"number": 1, "title": "a"}])],
    ],
    ids=["errore", "non-lista", "duplicati"],
)
def test_fetch_issues_marks_incomplete(pages):
    assert ec.fetch_issues(FakeClient(pages=list(pages)), "o/r")["complete"] is False


# ── 8–9. Compatibilità ACB e template ────────────────────────────────────────


def test_titles_match_acb_automated_pattern(ready_plan):
    plan, _, _ = ready_plan
    for item in plan["items"]:
        assert ACB_PATTERN.search(item["title"])
        assert ec.ACB_AUTOMATED.pattern == ACB_PATTERN.pattern
        assert item["title"] == f"follow-up: pagina e tema per {item['slug']}"
        assert item["labels"] == ["curation"]


def test_template_marker_and_text(ready_plan):
    plan, _, _ = ready_plan
    for item in plan["items"]:
        body = item["body"]
        first = body.splitlines()[0]
        assert ec.MARKER_RE.fullmatch(first).groups() == (item["slug"], item["kind"])
        assert "Co-Authored" not in body and "Generated with" not in body
        assert not re.search(r"Ã|â€|Â", body)
        assert "docs/explorer-ready-checklist.md" in body
        assert "frozen_at 2026-12-15T10:00:00Z" in body


# ── 10. Contratto del catalogo ───────────────────────────────────────────────


def test_build_catalog_exposes_the_fields_used():
    from src.data._registry import build_catalog

    registry = {"datasets": [{"slug": "x_y", "name": "X", "category": "", "period": {}}], "signals_by_id": {}}
    entry = build_catalog(registry)["datasets"][0]
    for key in ec.REQUIRED_FIELDS:
        assert key in entry, key


# ── 11. Contratto del workflow (solo dry-run) ────────────────────────────────


@pytest.fixture(scope="module")
def workflow():
    return yaml.load(WORKFLOW.read_text(encoding="utf-8"), Loader=yaml.BaseLoader)


def test_workflow_triggers(workflow):
    triggers = workflow["on"]
    assert set(triggers) == {"schedule", "workflow_dispatch"}
    assert triggers["schedule"] == [{"cron": "30 7 * * *"}]
    assert "include_slugs" in triggers["workflow_dispatch"]["inputs"]


def test_workflow_permissions_are_read_only(workflow):
    assert workflow["permissions"] == {}
    for name, job in workflow["jobs"].items():
        assert job.get("permissions") == {"contents": "read", "issues": "read"}, name
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "write" not in re.sub(r"#.*", "", text)


def test_workflow_never_applies_and_stays_out_of_u02(workflow):
    text = WORKFLOW.read_text(encoding="utf-8")
    code = re.sub(r"#.*", "", text)
    assert "--apply" not in code
    for forbidden in ("snapshots", "data.yml", "gs://", "GCS", "LAB_OPS_TOKEN", "repository_dispatch",
                      "actions/cache", "observablehq/cache", "secrets."):
        assert forbidden not in code, forbidden
    assert workflow["concurrency"] == {"group": "editorial-coverage", "cancel-in-progress": "false"}


def test_workflow_runs_every_phase(workflow):
    runs = "\n".join(step.get("run", "") for job in workflow["jobs"].values() for step in job["steps"])
    for command in ("src/data/catalog.json.py", "fetch-issues", " detect ", " plan ", " publish ", " check "):
        assert command in runs, command


# ── 12. Baseline versionata ──────────────────────────────────────────────────


def test_committed_baseline_is_valid():
    baseline = json.loads(BASELINE.read_text(encoding="utf-8"))
    assert ec.validate_baseline(baseline) == []
    assert BASELINE.read_text(encoding="utf-8") == ec.dump_baseline(baseline)


def test_cli_end_to_end_dry_run(tmp_path, catalog, baseline, issues):
    (tmp_path / "catalog.json").write_text(json.dumps(catalog), encoding="utf-8")
    (tmp_path / "baseline.json").write_text(json.dumps(baseline), encoding="utf-8")
    (tmp_path / "issues.json").write_text(json.dumps(issues), encoding="utf-8")
    p = lambda name: str(tmp_path / name)  # noqa: E731
    assert ec.main(["detect", "--catalog", p("catalog.json"), "--baseline", p("baseline.json"), "--out",
                    p("findings.json"), "--acb-sha-before", SHA, "--acb-sha-after", SHA,
                    "--now", "2026-12-15T10:00:00Z"]) == 0
    assert ec.main(["plan", "--findings", p("findings.json"), "--issues", p("issues.json"),
                    "--out", p("plan.json"), "--summary", p("summary.md")]) == 0
    assert ec.main(["publish", "--plan", p("plan.json"), "--results", p("results.json")]) == 0
    assert ec.main(["check", "--plan", p("plan.json"), "--results", p("results.json")]) == 0
    assert json.loads((tmp_path / "results.json").read_text(encoding="utf-8"))["mode"] == "dry-run"
    # input mancante: piano bloccato e check rosso
    assert ec.main(["detect", "--catalog", p("assente.json"), "--baseline", p("baseline.json"), "--out",
                    p("f2.json"), "--acb-sha-before", SHA, "--acb-sha-after", SHA]) == 0
    assert ec.main(["plan", "--findings", p("f2.json"), "--issues", p("issues.json"), "--out", p("p2.json")]) == 0
    assert ec.main(["check", "--plan", p("p2.json")]) == 1


# ── F11. Alias da catalogo e baseline, anche per slug presenti in entrambi ───


def with_url_change(catalog, baseline, slug, old, new):
    cat, base = copy.deepcopy(catalog), copy.deepcopy(baseline)
    for d in cat["datasets"]:
        if d["slug"] == slug:
            d["url_slug"] = new
            d["page_url"] = f"/dataset/{new}" if d["has_page"] else f"/schede/{new}" if d["has_card"] else None
    for e in base["datasets"]:
        if e["slug"] == slug:
            e["url_slug"] = old
    return cat, base


def test_url_slug_change_keeps_both_aliases(catalog, baseline, issues):
    cat, base = with_url_change(catalog, baseline, "beta_backlog", "beta-vecchio", "beta-nuovo")
    findings = run_detect(cat, base)
    assert findings["status"] == "ok", findings["errors"]
    assert findings["aliases"]["beta-vecchio"] == "beta_backlog"
    assert findings["aliases"]["beta-nuovo"] == "beta_backlog"
    extra = copy.deepcopy(issues)
    extra["issues"].append({"number": 500, "title": "follow-up: pagina e tema per beta-vecchio", "body": "",
                            "state": "closed", "state_reason": "completed"})
    plan = ec.plan(findings, extra)
    assert plan["status"] == "ok"
    assert "beta_backlog" not in [i["slug"] for i in plan["items"]]
    assert "beta-vecchio" not in {r["ref"] for r in plan["unresolved_refs"]}
    # beta_backlog non è candidato: la issue storica lo copre comunque se viene sollevato a mano
    with_include = ec.plan(findings, extra, include_slugs="beta_backlog")
    assert {a["slug"]: [r["number"] for r in a["issues"]] for a in with_include["already_requested"]}["beta_backlog"] == [210, 500]


def test_previous_alias_reassigned_to_another_dataset_blocks(catalog, baseline):
    # Nella baseline `beta_backlog` aveva url_slug `eps-new`, che ora è di `eps_new`.
    cat, base = with_url_change(catalog, baseline, "beta_backlog", "eps-new", "beta-backlog")
    findings = run_detect(cat, base)
    assert findings["status"] == "blocked"
    assert any("eps-new" in e and "ambiguo" in e for e in findings["errors"])
    assert ec.plan(findings, {"complete": True, "issues": []})["items"] == []


def test_current_alias_equal_to_other_baseline_slug_blocks(catalog, baseline):
    # Il nuovo url_slug di `gamma_card_backlog` coincide con lo slug storico `omega_gone`.
    cat, base = with_url_change(catalog, baseline, "gamma_card_backlog", "gamma-card-backlog", "omega_gone")
    for d in cat["datasets"]:
        if d["slug"] == "gamma_card_backlog":
            d["url_slug"] = "omega-gone"
            d["page_url"] = "/schede/omega-gone"
    findings = run_detect(cat, base)
    assert findings["status"] == "blocked"
    assert any("omega-gone" in e for e in findings["errors"])


# ── F12. Client limitato all'API GitHub ──────────────────────────────────────


@pytest.mark.parametrize(
    ("method", "url"),
    [
        ("GET", "http://api.github.com/repos/o/r/issues"),
        ("GET", "https://api.github.com.evil.example/repos/o/r/issues"),
        ("GET", "https://evil.example/repos/o/r/issues"),
        ("GET", "https://user:pw@api.github.com/repos/o/r/issues"),
        ("GET", "https://api.github.com:8443/repos/o/r/issues"),
        ("GET", "https://api.github.com/repos/altro/repo/issues"),
        ("GET", "https://api.github.com/repos/o/r/pulls"),
        ("GET", "https://api.github.com/repos/o/r/issues/1/comments"),
        ("GET", "https://api.github.com/repositories/99/issues"),
        ("GET", "https://api.github.com/repos/o/r/issues#x"),
        ("POST", "https://api.github.com/repos/o/r/issues/1"),
        ("POST", "https://api.github.com/repos/o/r/labels"),
        ("DELETE", "https://api.github.com/repos/o/r/issues/1"),
        ("PATCH", "https://api.github.com/repos/o/r/issues/1"),
    ],
)
def test_disallowed_destinations(method, url):
    assert ec.url_problem(method, url, "o/r", {42})


@pytest.mark.parametrize(
    ("method", "url"),
    [
        ("GET", "https://api.github.com/repos/o/r/issues?state=all&per_page=100"),
        ("GET", "https://api.github.com/repositories/42/issues?page=2"),
        ("GET", "https://api.github.com/repos/o/r/issues/7"),
        ("GET", "https://api.github.com/repos/o/r/labels/curation"),
        ("GET", "https://api.github.com/repos/o/r"),
        ("POST", "https://api.github.com/repos/o/r/issues"),
    ],
)
def test_allowed_destinations(method, url):
    assert ec.url_problem(method, url, "o/r", {42}) == ""


def test_http_client_refuses_before_any_network(monkeypatch):
    def boom(*args, **kwargs):
        raise AssertionError("nessuna richiesta deve partire")

    client = ec.HttpClient("token-finto", "o/r")
    monkeypatch.setattr(client._opener, "open", boom)
    with pytest.raises(ec.DisallowedURL):
        client.request("GET", "https://evil.example/repos/o/r/issues")
    with pytest.raises(ec.DisallowedURL):
        client.request("GET", "https://api.github.com/repositories/42/issues")  # id non ancora verificato


def test_http_client_does_not_follow_redirects():
    handler = ec._NoRedirect()
    assert handler.redirect_request(None, None, 302, "Found", {}, "https://evil.example/") is None
    client = ec.HttpClient("token-finto", "o/r")
    assert any(isinstance(h, ec._NoRedirect) for h in client._opener.handlers)


@pytest.mark.parametrize(
    "link",
    [
        '<http://api.github.com/repos/o/r/issues?page=2>; rel="next"',
        '<https://evil.example/repos/o/r/issues?page=2>; rel="next"',
        '<https://api.github.com/repos/altro/repo/issues?page=2>; rel="next"',
        '<https://api.github.com/repositories/99/issues?page=2>; rel="next"',
        '<https://api.github.com/repos/o/r/issues/1/comments?page=2>; rel="next"',
    ],
    ids=["http", "host", "altro-repo", "id-diverso", "percorso"],
)
def test_untrusted_pagination_link_is_not_followed(link):
    client = FakeClient(pages=[ec.Response(200, {"link": link}, [{"number": 1, "title": "a"}])])
    doc = ec.fetch_issues(client, "o/r")
    assert doc["complete"] is False and "non ammesso" in doc["error"]
    listing_calls = [c for c in client.calls if not c[1].endswith("/repos/o/r")]
    assert len(listing_calls) == 1  # il link non è stato seguito


def test_redirect_response_counts_as_incomplete_and_uncertain_post(ready_plan):
    doc = ec.fetch_issues(FakeClient(pages=[ec.Response(302, {"location": "https://evil.example"}, None)]), "o/r")
    assert doc["complete"] is False
    plan, aliases, existing = ready_plan

    class RedirectPost(FakeClient):
        def request(self, method, url, payload=None):
            if method == "POST":
                self.calls.append((method, url))
                return ec.Response(307, {"location": "https://evil.example"}, None)
            return super().request(method, url, payload)

    client = RedirectPost(existing)
    results = ec.publish(plan, client=client, repo="o/r", apply=True, aliases=aliases)
    assert results["status"] == "uncertain" and len(client.posts()) == 1


# ── F13. Input malformati: sempre `blocked`, mai eccezioni ───────────────────


MALFORMED = [None, [], "testo", 3, {}, {"datasets": None}, {"datasets": [None]}, {"datasets": [{}]},
             {"datasets": [{"slug": 1}]}, {"updated_at": 5, "datasets": []}]


@pytest.mark.parametrize("bad", MALFORMED)
def test_malformed_catalog_or_baseline_never_raises(bad, catalog, baseline, issues):
    for cat, base in ((bad, baseline), (catalog, bad)):
        findings = ec.detect(cat, base, now=NOW, acb_sha_before=SHA, acb_sha_after=SHA)
        assert findings["status"] == "blocked"
        assert ec.plan(findings, issues)["status"] == "blocked"


@pytest.mark.parametrize(
    "broken",
    [
        lambda c: mutate(c, "eps_new", name=""),
        lambda c: mutate(c, "eps_new", category="   "),
        lambda c: mutate(c, "eps_new", registry_source=""),
        lambda c: mutate(c, "eps_new", source=7),
        lambda c: mutate(c, "eps_new", years=["2020"]),
        lambda c: mutate(c, "eps_new", published=1),
        lambda c: {**c, "datasets": [{**d, "slug": "Eps New"} if d["slug"] == "eps_new" else d for d in c["datasets"]]},
        lambda c: mutate(c, "eps_new", url_slug="eps_new"),
    ],
    ids=["name", "category", "registry_source", "source", "years", "published-int", "slug", "url_slug"],
)
def test_catalog_required_values(broken, catalog, baseline):
    assert run_detect(broken(catalog), baseline)["status"] == "blocked"


@pytest.mark.parametrize(
    "broken",
    [
        lambda b: {**b, "frozen_at": "ieri"},
        lambda b: {**b, "acb_context_sha": "d01a725"},
        lambda b: {**b, "source_commit": 12},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "url_slug": 5}] + b["datasets"][1:]},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "url_slug": "Con Spazi"}] + b["datasets"][1:]},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "registry_source": ""}] + b["datasets"][1:]},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "has_page": "true"}] + b["datasets"][1:]},
        lambda b: {**b, "datasets": [{**b["datasets"][0], "slug": None}] + b["datasets"][1:]},
    ],
    ids=["frozen_at", "sha-corto", "commit-int", "url-int", "url-spazi", "repo-vuoto", "bool-stringa", "slug-null"],
)
def test_baseline_required_values(broken, catalog, baseline):
    assert run_detect(catalog, broken(baseline))["status"] == "blocked"


@pytest.mark.parametrize(
    "bad_issue",
    [None, {"title": "x"}, {"number": "1", "title": "x"}, {"number": True, "title": "x", "state": "open"},
     {"number": 1, "title": 2, "state": "open"}, {"number": 1, "title": "x", "body": 3, "state": "open"},
     {"number": 1, "title": "x", "state": "boh"}, {"number": 1, "title": "x", "state": "open", "state_reason": 1}],
)
def test_malformed_issue_listing_blocks(bad_issue, catalog, baseline, issues):
    broken = copy.deepcopy(issues)
    broken["issues"].append(bad_issue)
    assert run_plan(catalog, baseline, broken)["status"] == "blocked"


@pytest.mark.parametrize("bad", [None, [], "x", {"schema_version": 1, "status": "ok"},
                                 {"schema_version": 1, "status": "ok", "classes": {}, "aliases": {}}])
def test_malformed_findings_never_raise(bad, issues):
    assert ec.plan(bad, issues)["status"] == "blocked"


@pytest.mark.parametrize(
    "items",
    [None, "x", [None], [{"slug": "a"}], [{"slug": "a", "kind": "A", "title": "altro", "body": "", "labels": ["curation"]}],
     [{"slug": "a", "kind": "Z", "title": "follow-up: pagina e tema per a", "body": "", "labels": ["curation"]}],
     [{"slug": "a", "kind": "A", "title": "follow-up: pagina e tema per a", "body": "senza marcatore", "labels": ["curation"]}],
     [{"slug": "a", "kind": "A", "title": "follow-up: pagina e tema per a",
       "body": "<!-- dcl:editorial-coverage v=1 slug=a kind=A -->", "labels": ["bug"]}]],
)
def test_malformed_plan_items_block_before_any_call(items):
    client = FakeClient()
    results = ec.publish({"status": "ok", "cap": 5, "items": items}, client=client, repo="o/r", apply=True, aliases={})
    assert results["status"] in ("blocked", "failed")
    assert client.calls == []


def test_cli_never_tracebacks_on_bad_files(tmp_path, issues):
    bad = tmp_path / "bad.json"
    bad.write_text("[1, 2", encoding="utf-8")
    p = lambda name: str(tmp_path / name)  # noqa: E731
    (tmp_path / "issues.json").write_text(json.dumps(issues), encoding="utf-8")
    assert ec.main(["detect", "--catalog", p("bad.json"), "--baseline", p("bad.json"), "--out", p("f.json")]) == 0
    assert json.loads((tmp_path / "f.json").read_text(encoding="utf-8"))["status"] == "blocked"
    assert ec.main(["plan", "--findings", p("bad.json"), "--issues", p("issues.json"), "--out", p("pl.json")]) == 0
    assert ec.main(["check", "--plan", p("bad.json")]) == 1
    (tmp_path / "list.json").write_text("[]", encoding="utf-8")
    assert ec.main(["check", "--plan", p("list.json")]) == 1
    assert ec.main(["detect", "--catalog", p("bad.json"), "--baseline", p("bad.json"), "--out", p("g.json"),
                    "--now", "non-una-data"]) == 1
