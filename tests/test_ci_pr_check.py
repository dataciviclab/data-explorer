"""Test della CI delle PR (U-02, accordo su platform-prototype#4).

Classificazione dei file, trigger e struttura di pr-check.yml, isolamento di
rete delle verifiche offline, attribuzione del traffico GCS. Tutto offline.
"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import build_cards  # noqa: E402
import ci_classify  # noqa: E402
import ci_offline  # noqa: E402
import prefetch  # noqa: E402

WORKFLOW = yaml.safe_load((ROOT / ".github/workflows/pr-check.yml").read_text(encoding="utf-8"))
JOBS = WORKFLOW["jobs"]
ON = WORKFLOW[True]  # PyYAML legge la chiave `on` come booleano


# ── Allowlist e classificazione ─────────────────────────────────────────────


def test_allowlist_reale_minima_e_motivata():
    entries = ci_classify.load_allowlist()
    assert entries, "allowlist vuota"
    assert all(reason for _, reason in entries)
    patterns = {p for p, _ in entries}
    # Mai nell'allowlist: CI, classificazione, build del sito, dati.
    for forbidden in (".github/workflows/pr-check.yml", ".github/ci-offline-allowlist.txt", "scripts/ci_classify.py",
                      "scripts/ci_offline.py", "scripts/**", "src/**", "catalog/**", "package.json"):
        assert forbidden not in patterns


@pytest.mark.parametrize(("text", "message"), [
    ("tests/**\n", "senza motivo"),
    ("tests/**  #   \n", "senza motivo"),
    ("../fuori  # motivo\n", "pattern non valido"),
    ("/assoluto  # motivo\n", "pattern non valido"),
])
def test_allowlist_non_valida(tmp_path, text, message):
    path = tmp_path / "allow.txt"
    path.write_text(text, encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        ci_classify.load_allowlist(path)


@pytest.mark.parametrize(("files", "integration"), [
    # PR P5 (#337) e P3: solo file fuori dal build del sito → solo offline.
    (["scripts/egress_preflight.py", "scripts/snapshot.py", ".github/workflows/data.yml", "tests/test_egress_preflight.py"], False),
    (["scripts/shadow-equivalence.mjs", "tests/shadow-equivalence.test.mjs", ".github/workflows/site-from-snapshot.yml"], False),
    (["docs/snapshots.md"], False),
    # Qualsiasi file fuori allowlist → build completo, anche uno solo.
    (["tests/test_x.py", "src/data/farmacie.json.py"], True),
    (["scripts/build_cards.py"], True),
    (["scripts/prefetch.py"], True),
    (["scripts/ci_classify.py"], True),
    ([".github/ci-offline-allowlist.txt"], True),
    ([".github/workflows/pr-check.yml"], True),
    (["package.json"], True),
    (["catalog/themes.json"], True),
    (["src/data/_util.py"], True),
    (["scripts/egress_preflight.py.bak"], True),
    ([], True),  # diff illeggibile o vuoto: build completo
])
def test_classificazione_conservativa(files, integration):
    result = ci_classify.classify(files, ci_classify.load_allowlist())
    assert result["integration"] is integration, result


def test_glob_dell_allowlist():
    entries = [("tests/**", "t"), ("scripts/a.py", "a"), ("docs/*.md", "d")]
    assert ci_classify.allowed("tests/sub/dir/x.py", entries)
    assert ci_classify.allowed("scripts/a.py", entries)
    assert ci_classify.allowed("docs/x.md", entries)
    assert not ci_classify.allowed("docs/sub/x.md", entries), "* non attraversa le cartelle"
    assert not ci_classify.allowed("scripts/a.pyc", entries)
    assert not ci_classify.allowed("src/tests/x.py", entries)


# ── Trigger e struttura del workflow ────────────────────────────────────────


def test_trigger_senza_filtro_paths_e_avvio_del_maintainer_senza_input():
    # Nessun filtro paths: un filtro escludeva file da validare e, con check
    # obbligatori, lascerebbe la PR in attesa per sempre.
    assert ON["pull_request"] == {"branches": ["main"]}
    # Avvio del maintainer: si valida sempre github.sha, nessun input da cui
    # derivare un commit diverso da quello su cui si attaccano i check.
    assert not (ON["workflow_dispatch"] or {}).get("inputs")
    assert "push" not in ON, "nessun trigger su push"
    assert WORKFLOW["permissions"] == {"contents": "read"}


def test_checkout_predefinito_merge_commit_e_senza_credenziali_persistite():
    for job in JOBS:
        for step in _steps(job):
            if step.get("uses", "").startswith("actions/checkout@"):
                assert "ref" not in (step.get("with") or {}), f"{job}: checkout del merge commit (predefinito)"
                assert step["with"]["persist-credentials"] is False, job


def _steps(job):
    return JOBS[job]["steps"]


def _runs(job):
    return "\n".join(step.get("run", "") for step in _steps(job))


def test_job_offline_preparazione_con_rete_poi_solo_verifiche_isolate():
    steps = _steps("offline")
    names = [step.get("name") or step.get("uses") for step in steps]
    probe = names.index("Verify network isolation")
    # Prima della verifica: solo preparazione (checkout, Node, Python, npm ci),
    # dichiarata come tale; nessun passo che legga dati.
    for step in steps[:probe]:
        assert step["name"].startswith("Preparazione (rete): "), step
    # Dopo: ogni comando gira dentro il namespace senza rete.
    for step in steps[probe + 1:]:
        assert step["run"].startswith("python3 scripts/ci_offline.py run -- "), step
    assert names.index("Lint") > probe and names.index("Unit tests (no network)") > probe
    runs = _runs("offline")
    for reading in ("prefetch.py", "npm run cards", "build:loaders", "npm run audit"):
        assert reading not in runs
    assert "DCL_CLIENT_NAME" not in str(JOBS["offline"])


def test_integrazione_attribuita_e_solo_per_le_pr_che_la_richiedono():
    job = JOBS["integration"]
    assert job["needs"] == ["classify", "offline"]
    assert job["if"] == "needs.classify.outputs.integration == 'true'"
    assert job["env"]["DCL_CLIENT_NAME"] == "dcl-data-explorer-pr/${{ github.run_id }}"
    attribution = next(s for s in _steps("integration") if s.get("name") == "Require traffic attribution")
    assert "dcl-unknown" in attribution["run"] and "exit 1" in attribution["run"]
    runs = _runs("integration")
    for reading in ("prefetch.py", "npm run cards", "npm run build:loaders"):
        assert reading in runs
    # Nessun altro job può leggere GCS.
    assert set(JOBS) == {"classify", "offline", "integration"}
    for name in ("classify", "offline"):
        assert "prefetch.py" not in _runs(name) and "build:loaders" not in _runs(name)


def test_cartella_delle_schede_errore_nelle_pr_avviso_nella_giornaliera():
    """DE#390, D2: senza `--strict-folders` l'errore diventerebbe un avviso."""
    (cards,) = [s["run"].strip() for s in _steps("integration") if s.get("name") == "Generate dataset cards"]
    assert cards == "npm run cards -- --strict-folders"
    for daily in (".github/workflows/data.yml", "scripts/snapshot.py"):
        assert "--strict-folders" not in (ROOT / daily).read_text(encoding="utf-8"), daily


def test_avvio_del_maintainer_con_cache_solo_in_lettura():
    writes = [s for s in _steps("integration") if s.get("uses", "").startswith("actions/cache@")]
    reads = [s for s in _steps("integration") if s.get("uses", "").startswith("actions/cache/restore@")]
    assert writes and all(s["if"] == "github.event_name == 'pull_request'" for s in writes)
    assert reads and all(s["if"] == "github.event_name == 'workflow_dispatch'" for s in reads)


def test_pr_da_fork_integrazione_rossa_prima_di_qualsiasi_checkout():
    """Saltato varrebbe verde: per una PR da fork il job integration fallisce,
    prima del checkout. Il contributo passa da una PR interna con gli stessi
    commit (la run a mano sullo stesso SHA non sblocca la PR: prova T5)."""
    steps = _steps("integration")
    first = steps[0]
    assert first["if"] == "needs.classify.outputs.fork == 'true'"
    assert "exit 1" in first["run"] and "GITHUB_STEP_SUMMARY" in first["run"]
    assert "refs/heads/fork/pr-" in first["run"] and "gh pr create --base main --head fork/pr-" in first["run"]
    assert "docs/ci-pr-check.md" in first["run"] and "gh workflow run" not in first["run"]
    assert (ROOT / "docs/ci-pr-check.md").exists()
    checkout = next(i for i, s in enumerate(steps) if s.get("uses", "").startswith("actions/checkout@"))
    assert checkout > 0
    fork_step = next(s for s in _steps("classify") if s.get("id") == "fork")
    assert "head.repo.full_name" in str(fork_step)
    # Nessun segreto nei job che eseguono codice della PR.
    assert "secrets." not in str(WORKFLOW)


def test_classify_usa_classificatore_e_allowlist_di_main():
    run = next(s for s in _steps("classify") if s.get("id") == "classify")["run"]
    assert 'git show "$BASE:scripts/ci_classify.py"' in run
    assert 'git show "$BASE:.github/ci-offline-allowlist.txt"' in run
    assert "python3 scripts/ci_classify.py" not in run, "mai il classificatore della PR"
    assert 'if [ "$EVENT" = workflow_dispatch ]' in run and "integration=true" in run
    assert "decision=true" in run  # assenza o errore: build completo


# ── Classificazione su un repository git reale (rinomine, cancellazioni, base) ──


def _git(repo, *args):
    subprocess.run(["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", *args],
                   check=True, capture_output=True)


def _repo(tmp_path, classifier=True):
    repo = tmp_path / "repo"
    (repo / "src").mkdir(parents=True)
    (repo / "tests").mkdir()
    (repo / "scripts").mkdir()
    (repo / ".github").mkdir()
    (repo / "src/pagina.md").write_text("a\n", encoding="utf-8")
    (repo / "src/altra.md").write_text("b\n", encoding="utf-8")
    (repo / "tests/test_a.py").write_text("c\n", encoding="utf-8")
    if classifier:
        shutil.copy(ROOT / "scripts/ci_classify.py", repo / "scripts/ci_classify.py")
        (repo / ".github/ci-offline-allowlist.txt").write_text("tests/**  # test\n", encoding="utf-8")
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-qm", "base")
    _git(repo, "checkout", "-qb", "pr")
    return repo


def _sha(repo, ref="HEAD"):
    return subprocess.run(["git", "-C", str(repo), "rev-parse", ref], capture_output=True, text=True,
                          check=True).stdout.strip()


@pytest.mark.parametrize(("change", "integration"), [
    (lambda r: _git(r, "mv", "src/pagina.md", "tests/pagina.md"), True),   # rinomina dal sito ai test
    (lambda r: _git(r, "rm", "-q", "src/altra.md"), True),                # cancellazione di un file del sito
    (lambda r: _git(r, "mv", "tests/test_a.py", "tests/test_b.py"), False),  # rinomina dentro l'allowlist
])
def test_rinomine_e_cancellazioni(tmp_path, change, integration):
    repo = _repo(tmp_path)
    base = _sha(repo)
    change(repo)
    _git(repo, "commit", "-qm", "pr")
    files = ci_classify.changed_files(base, _sha(repo), repo)
    result = ci_classify.classify(files, [("tests/**", "test")])
    assert result["integration"] is integration, (files, result)


def _classify_step(repo, base, head, tmp_path):
    """Esegue il passo `Classify changed files` del workflow com'è scritto."""
    bash = shutil.which("bash")
    python3 = shutil.which("python3")
    if not bash or not python3 or "WindowsApps" in python3:
        pytest.skip("bash e python3 necessari")
    run = next(s for s in _steps("classify") if s.get("id") == "classify")["run"]
    out, summary = tmp_path / "out.txt", tmp_path / "summary.md"
    env = {**os.environ, "EVENT": "pull_request", "BASE": base, "HEAD": head, "RUNNER_TEMP": str(tmp_path),
           "GITHUB_OUTPUT": str(out), "GITHUB_STEP_SUMMARY": str(summary), "GITHUB_WORKSPACE": str(repo)}
    done = subprocess.run([bash, "-e", "-c", run], cwd=repo, env=env, capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return out.read_text(encoding="utf-8").strip(), done.stdout


def test_la_pr_non_puo_allargare_l_allowlist_e_usarla(tmp_path):
    repo = _repo(tmp_path)
    base = _sha(repo)
    # La PR allarga allowlist e classificatore a tutto e tocca il sito.
    (repo / ".github/ci-offline-allowlist.txt").write_text("**  # tutto\n", encoding="utf-8")
    script = repo / "scripts/ci_classify.py"
    script.write_text(script.read_text(encoding="utf-8").replace('"integration": True', '"integration": False'),
                      encoding="utf-8")
    (repo / "src/pagina.md").write_text("cambiata\n", encoding="utf-8")
    _git(repo, "commit", "-qam", "pr")
    output, _ = _classify_step(repo, base, _sha(repo), tmp_path)
    assert output == "integration=true"


def test_solo_file_in_allowlist_di_main_niente_integrazione(tmp_path):
    repo = _repo(tmp_path)
    base = _sha(repo)
    (repo / "tests/test_a.py").write_text("cambiato\n", encoding="utf-8")
    _git(repo, "commit", "-qam", "pr")
    output, _ = _classify_step(repo, base, _sha(repo), tmp_path)
    assert output == "integration=false"


def test_main_senza_classificatore_build_completo(tmp_path):
    repo = _repo(tmp_path, classifier=False)
    base = _sha(repo)
    (repo / "tests/test_a.py").write_text("cambiato\n", encoding="utf-8")
    _git(repo, "commit", "-qam", "pr")
    output, stdout = _classify_step(repo, base, _sha(repo), tmp_path)
    assert output == "integration=true" and "::warning::" in stdout


# ── Isolamento delle verifiche offline ──────────────────────────────────────

NET_DEV = "Inter-|   Receive\n face |bytes\n    lo: 0 0\n"
NET_DEV_ETH = NET_DEV + "  eth0: 1 2\n"


def _no_dns(host):
    raise OSError("no dns")


def test_stato_di_rete_dentro_il_namespace():
    assert ci_offline.inside_status(NET_DEV, _no_dns) == ci_offline.ISOLATED
    assert ci_offline.inside_status(NET_DEV_ETH, _no_dns).startswith("NON ISOLATO interfacce=['eth0']")
    assert "dns=True" in ci_offline.inside_status(NET_DEV, lambda host: [("ok",)])


@pytest.mark.skipif(not Path("/proc/net/dev").exists(), reason="solo Linux")
def test_prefisso_scelto_solo_se_verificato():
    outcomes = {"a": "NON ISOLATO interfacce=['eth0'] dns=True", "b": ci_offline.ISOLATED}
    assert ci_offline.isolation_prefix([["a"], ["b"]], probe=lambda p: outcomes[p[0]]) == ["b"]
    with pytest.raises(RuntimeError, match="nessun isolamento di rete verificato"):
        ci_offline.isolation_prefix([["a"]], probe=lambda p: outcomes[p[0]])


def test_fuori_da_linux_non_si_esegue(monkeypatch):
    monkeypatch.setattr(ci_offline.os, "name", "nt")
    with pytest.raises(RuntimeError, match="solo su Linux"):
        ci_offline.isolation_prefix()


def _isolation_available():
    try:
        ci_offline.isolation_prefix()
        return True
    except RuntimeError:
        return False


@pytest.mark.skipif(not Path("/proc/net/dev").exists() or not _isolation_available(),
                    reason="namespace di rete non disponibile")
def test_il_comando_offline_non_vede_la_rete():
    probe = "import socket\ntry:\n    socket.create_connection(('192.0.2.1', 443), timeout=3)\n    print('RETE')\nexcept OSError as e:\n    print('BLOCCATA', e.errno)\n"
    out = subprocess.run([sys.executable, str(ROOT / "scripts/ci_offline.py"), "run", "--", sys.executable, "-c", probe],
                         capture_output=True, text=True, check=False)
    assert out.returncode == 0, out.stderr
    assert out.stdout.startswith("BLOCCATA")


@pytest.mark.skipif(os.environ.get("GITHUB_ACTIONS") != "true", reason="verifica del runner GitHub")
def test_sul_runner_github_l_isolamento_e_disponibile():
    assert ci_offline.isolation_prefix()[0] in ("unshare", "sudo")


# ── Attribuzione del traffico ───────────────────────────────────────────────


@pytest.mark.parametrize(("value", "ok"), [
    (None, False), ("", False), ("dcl-unknown/0", False), ("nome con spazi", False),
    ("dcl-data-explorer-pr/123", True), ("dcl-locale-matteo/1", True),
])
def test_identita_obbligatoria_negli_script_python(monkeypatch, value, ok):
    if value is None:
        monkeypatch.delenv("DCL_CLIENT_NAME", raising=False)
    else:
        monkeypatch.setenv("DCL_CLIENT_NAME", value)
    assert prefetch.require_client_name() is ok
    assert build_cards.require_client_name() is ok


def test_prefetch_senza_identita_non_esegue_loader(tmp_path, monkeypatch):
    monkeypatch.delenv("DCL_CLIENT_NAME", raising=False)
    report = tmp_path / "report.txt"
    report.write_text("farmacie\n", encoding="utf-8")
    assert prefetch.main(["--report", str(report)]) == 1


@pytest.mark.skipif(shutil.which("node") is None, reason="node non disponibile")
@pytest.mark.parametrize(("value", "code"), [(None, 1), ("dcl-unknown/0", 1), ("dcl-data-explorer-pr/1", 0)])
def test_identita_obbligatoria_negli_script_npm(value, code):
    env = {k: v for k, v in os.environ.items() if k != "DCL_CLIENT_NAME"}
    if value is not None:
        env["DCL_CLIENT_NAME"] = value
    out = subprocess.run(["node", str(ROOT / "scripts/require-client-name.mjs")], env=env, capture_output=True, check=False)
    assert out.returncode == code


def test_gli_script_npm_che_leggono_gcs_richiedono_l_identita():
    import json

    scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
    for name in ("cards", "cards:dry", "build:loaders", "dev:loaders"):
        assert scripts[name].startswith("node scripts/require-client-name.mjs && "), name
    for name in ("build", "dev", "test", "lint"):
        assert "require-client-name" not in scripts[name], name


# ── DCL_CLIENT_NAME in tutti i workflow che invocano gli script modificati ──

_GUARDED = ("prefetch.py", "build_cards.py", "npm run cards", "build:loaders", "dev:loaders", "snapshot.py build")


def _workflows():
    for path in sorted((ROOT / ".github/workflows").glob("*.yml")):
        yield path.name, yaml.safe_load(path.read_text(encoding="utf-8"))


def test_ogni_passo_che_legge_gcs_ha_un_identita_valida():
    """data.yml e pr-check.yml: ogni passo che invoca uno script che ora esige
    DCL_CLIENT_NAME lo riceve, valido, dal job o dal workflow. Dopo il cutover
    il deploy non legge GCS (compila dallo snapshot)."""
    seen = {}
    for name, workflow in _workflows():
        for job_name, job in workflow["jobs"].items():
            for step in job.get("steps", []):
                run = step.get("run", "")
                if not any(g in run for g in _GUARDED):
                    continue
                env = {**(workflow.get("env") or {}), **(job.get("env") or {}), **(step.get("env") or {})}
                value = str(env.get("DCL_CLIENT_NAME", "")).replace("${{ github.run_id }}", "12345678901")
                assert value, f"{name}/{job_name}: {run.splitlines()[0]} senza DCL_CLIENT_NAME"
                assert build_cards.require_client_name.__code__  # stessa regola degli script
                os.environ["DCL_CLIENT_NAME"] = value
                try:
                    assert prefetch.require_client_name() and build_cards.require_client_name(), value
                finally:
                    del os.environ["DCL_CLIENT_NAME"]
                seen.setdefault(name, set()).add(value)
    assert seen == {
        "data.yml": {"dcl-data-explorer-snapshot/12345678901"},
        "pr-check.yml": {"dcl-data-explorer-pr/12345678901"},
    }


def test_il_deploy_non_invoca_script_che_leggono_gcs():
    workflow = dict(_workflows())["deploy.yml"]
    for job in workflow["jobs"].values():
        for step in job.get("steps", []):
            assert not any(g in step.get("run", "") for g in _GUARDED), step


# ── Review di Gabri (platform-prototype#4, commento 7465686231) ──────────────


def test_offline_installa_senza_eseguire_codice_dei_pacchetti_con_la_rete():
    steps = _steps("offline")
    names = [s.get("name") for s in steps]
    npm = next(s for s in steps if s.get("name") == "Preparazione (rete): dipendenze npm")
    assert "--ignore-scripts" in npm["run"]
    python = next(s for s in steps if s.get("name") == "Preparazione (rete): Python")
    assert python["env"]["PIP_ONLY_BINARY"] == ":all:"
    check = names.index("Preparazione (rete): dipendenze Python ammesse")
    assert check < names.index("Preparazione (rete): Python")
    assert "ci_offline.py check-sources requirements.txt requirements-dev.txt" in steps[check]["run"]
    rebuild = names.index("Install scripts (no network)")
    assert names.index("Verify network isolation") < rebuild < names.index("Lint")
    assert steps[rebuild]["run"] == "python3 scripts/ci_offline.py run -- npm rebuild --offline"


@pytest.mark.parametrize(("line", "ok"), [
    ("duckdb>=1.5.3,<2", True),
    ("pyyaml>=6.0  # commento", True),
    ("lab-connectors==0.20.0", True),
    ("lab-connectors[duckdb]==0.20.0", True),
    ('pkg==1.0 ; python_version >= "3.12"', True),
    ("pkg==1.0 --hash=sha256:abc", False),
    ("pkg==1.0 \\", False),
    ("vendor/pkg", False),
    ("pkg/sub", False),
    ("file:vendor/pkg", False),
    ("git+https:host/x", False),
    ("svn+ssh:x", False),
    ("hg+http:x", False),
    ("lab-connectors @ git+https://github.com/dataciviclab/lab-connectors.git", False),
    ("lab-connectors @ git+https://github.com/dataciviclab/lab-connectors.git@v0.18.0", False),
    ("lab-connectors @ git+https://github.com/altri/lab-connectors.git", False),
    ("pkg @ https://example.org/pkg-1.0.tar.gz", False),
    ("pkg @ git+https://github.com/dataciviclab.evil.com/x.git", False),
    ("git+https://github.com/dataciviclab/lab-connectors.git", False),
    ("-e .", False),
    ("./locale", False),
    ("-r altri.txt", False),
    ("--extra-index-url https://example.org/simple", False),
    ("-i https://example.org/simple", False),
    ("--trusted-host example.org", False),
    ("pkg-1.0-py3-none-any.whl", False),
])
def test_dipendenze_python_ammesse(line, ok):
    assert (ci_offline.check_sources(line + "\n") == []) is ok, ci_offline.check_sources(line)


def test_requirements_reale_ammesso():
    assert ci_offline.check_sources((ROOT / "requirements.txt").read_text(encoding="utf-8")) == []


def test_requirements_include_extra_gcs_per_firma_clean():
    """signed_url importa google-cloud-storage: l'extra gcs deve esserci in CI."""
    linee = [
        line.split("#", 1)[0].strip()
        for line in (ROOT / "requirements.txt").read_text(encoding="utf-8").splitlines()
    ]
    assert any(line.startswith("lab-connectors[gcs]==") for line in linee)


def test_requirements_dev_reale_ammesso():
    assert ci_offline.check_sources((ROOT / "requirements-dev.txt").read_text(encoding="utf-8")) == []


def test_jsonschema_fuori_dal_contratto_condiviso_dei_loader():
    """`jsonschema` serve solo al generatore del manifest, non al build dei dati."""
    shared = (ROOT / "requirements.txt").read_text(encoding="utf-8")
    assert "jsonschema" not in shared
    assert "jsonschema" in (ROOT / "requirements-dev.txt").read_text(encoding="utf-8")


def test_codeowners_review_incrociata_su_github():
    text = (ROOT / ".github/CODEOWNERS").read_text(encoding="utf-8")
    rules = [line.split() for line in text.splitlines() if line.strip() and not line.startswith("#")]
    assert rules == [["/.github/", "@matteocavo", "@Gabrymi93"]]


def test_loopback_acceso_prima_di_cedere_i_privilegi():
    """Run della PR 340: con `lo` spenta il test del crawl (server locale)
    falliva con «fetch failed». La loopback si accende nel namespace, da root,
    prima di setpriv; nessuna altra interfaccia."""
    for prefix in ci_offline.candidates():
        at = prefix.index("sh")
        assert prefix[at:at + 4] == ci_offline.LOOPBACK_UP
        assert "ip link set lo up" in prefix[at + 2] and "eth" not in prefix[at + 2]
        if "setpriv" in prefix:
            assert at < prefix.index("setpriv")


@pytest.mark.skipif(not Path("/proc/net/dev").exists() or not _isolation_available(),
                    reason="namespace di rete non disponibile")
def test_nel_namespace_la_loopback_funziona_e_la_rete_no():
    probe = chr(10).join([
        "import socket, threading",
        "srv = socket.socket(); srv.bind(('127.0.0.1', 0)); srv.listen(1)",
        "port = srv.getsockname()[1]",
        "threading.Thread(target=lambda: srv.accept(), daemon=True).start()",
        "socket.create_connection(('127.0.0.1', port), timeout=3)",
        "try:",
        "    socket.create_connection(('192.0.2.1', 443), timeout=3); print('RETE')",
        "except OSError:",
        "    print('LOOPBACK_OK_RETE_BLOCCATA')",
    ])
    out = subprocess.run([sys.executable, str(ROOT / "scripts/ci_offline.py"), "run", "--", sys.executable, "-c", probe],
                         capture_output=True, text=True, check=False)
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == "LOOPBACK_OK_RETE_BLOCCATA"


def test_integration_usa_wif_senza_segreti_statici():
    job = JOBS["integration"]
    assert job["permissions"] == {"contents": "read", "id-token": "write"}
    steps = _steps("integration")
    auth = next(s for s in steps if str(s.get("uses", "")).startswith("google-github-actions/auth@"))
    assert auth.get("if") == "env.DCL_CLEAN_SIGNING == 'on'"
    assert "workload_identity_provider" in auth["with"]
    assert "project_id" in auth["with"]
    assert "service_account" not in auth["with"]
    assert "DCL_GCS_SIGNER" in job["env"]
    assert "vars.DCL_CLEAN_SIGNING || 'off'" in job["env"]["DCL_CLEAN_SIGNING"]
    assert "secrets." not in str(WORKFLOW)
    auth_idx = steps.index(auth)
    for name in ("Python setup",):
        assert next(i for i, s in enumerate(steps) if s.get("name") == name) < auth_idx
    assert next(i for i, s in enumerate(steps) if s.get("uses", "").startswith("actions/setup-node@")) < auth_idx
    assert next(i for i, s in enumerate(steps) if "npm ci" in str(s.get("run", ""))) < auth_idx
    assert auth_idx < next(
        i for i, s in enumerate(steps) if s.get("name") == "Prefetch loader cache (parallel)"
    )
