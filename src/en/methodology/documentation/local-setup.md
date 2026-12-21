---
title: 'Local setup'
head: '<meta name="description" content="Setup for contributors, from a single dataset repository to the Lab''s multi-repo workspace.">'
toc: true
---

# Local setup

A guide for anyone who wants to work on DataCivicLab's data or code.

**Two paths, not one:**

1. **Contributor on a project**: you clone *one* repository and that is all you need (recommended)
2. **Multi-repo workspace**: core team or cross-repository work (toolkit, incubator, …)

If you are part of the core team, the internal guide is in `lab-ops/operations/local-setup.md`
(private repository).

## Requirements

- **Git**
- **Python 3.12+**
- **Make** + bash (Linux, macOS, or Windows with [WSL](https://learn.microsoft.com/windows/wsl/))
- VS Code (optional)

---

## 1. Contributor on a single project (recommended)

You don't need to clone the whole Lab. Each data repository is a vertical unit with its own
Makefile, pyproject and tests.

```bash
git clone https://github.com/dataciviclab/open-siope.git
cd open-siope
# if the repository has a standard Makefile:
make setup && make check
# otherwise:
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
```

Replace `open-siope` with the project you are interested in. Examples:

| Project | Repository |
|---|---|
| Public spending | `dataciviclab/open-siope` |
| Constitution | `dataciviclab/costituzione-italiana` |
| State aid | `dataciviclab/rna-aiuti-stato` |
| Full list | [dataciviclab org](https://github.com/orgs/dataciviclab/repositories) |

### Fork and PR

1. **Fork** the repository you need
2. **Clone your fork**
3. **Upstream**: `git remote add upstream https://github.com/dataciviclab/<repo>.git`
4. **Branch**: never work on `main`
5. **PR** from your fork to the original repository

You will find open issues in the project repository or among the `good first issue` items in the hub.

---

## 2. Multi-repo workspace (core / cross-repository)

The workspace is a folder with **many clones** (toolkit, infra, projects grouped by domain).
It is not a single git repository: the path/role **contract** lives in the public hub.

### Standard layout

```text
dataciviclab-workspace/
  toolkit/                 # core
  lab-connectors/          # core
  dcl-mcp/                 # core: the Lab's single MCP server
  infra/                   # hub, incubator, SO, explorer, …
  incubation/              # candidates
  diritto-legge/           # domains (human-defined grouping)
  economia-finanza/
  investimenti-territorio/
  pubblica-amministrazione/
  Makefile                 # forwarder → infra/dataciviclab/workspace/Makefile
  .venv/
  .env
```

The tools read `workspace.toml` (in the hub, `infra/dataciviclab/workspace/`):
they do not hard-code the domain names, so you can reorganise the folders without
breaking the contract.

### Setup

```bash
mkdir dataciviclab-workspace && cd dataciviclab-workspace

# 1. Hub (contract + docs)
git clone https://github.com/dataciviclab/dataciviclab.git infra/dataciviclab

# 2. Root Makefile = forwarder to the hub (no drift, updates with the hub)
printf 'include infra/dataciviclab/workspace/Makefile\n' > Makefile

# 3. Core repositories + essential infra
make clone-core

# 4. Python environment + editable install
make setup

# 5. Check
make check
make doctor
make status
```

Estimated time: a few minutes, depending on your connection.

> **Do you already have an old `Makefile` at the root** (`find` auto-discovery)? Replace it
> with the forwarder: the `test`/`lint`/`info` targets now live in the contract Makefile,
> driven by the workspace's real paths (`ws.py print-paths`).

### Workspace commands

| Command | What it does |
|---|---|
| `make help` | Command map (lifecycle + dev loop) |
| `make setup` | `.venv` + core/essential install from the contract |
| `make clone-core` | Clones core + essential infra |
| `make clone SLUG=open-siope` | Clones a data repository from the contract |
| `make status` | What is cloned / what is missing |
| `make doctor` | Validates the layout against `workspace.toml` |
| `make env` | `.env.example` → `.env` if missing |
| `make mcp` | Generates `.mcp.json` for AI agents |
| `make test` / `make lint` | Tests and lint on every Python repository in the contract |
| `make contributor` | Fork/upstream instructions for the repositories present |

### Environment and secrets

```bash
make env
# fill in at least GITHUB_TOKEN in .env
```

`GITHUB_TOKEN` is the only required one, for MCP and GitHub automations.

### MCP (AI agents)

```bash
make mcp
```

Generates `.mcp.json` at the workspace root from the hub template
(`scripts/mcp-servers.json`): the **`dataciviclab`** server
([dcl-mcp](https://github.com/dataciviclab/dcl-mcp)) for context, published
data and discussions, plus the generic `github` and `fetch` servers. The local
pipeline is used from the CLI (`toolkit`, `so-source`), not from an MCP server:
the `toolkit` and `source-observatory` servers were removed on 19 December 2026.
For OpenCode: copy the content into `opencode.json` → `mcp` (or use
`_local/mcp/run-with-env.sh` if present).

What each server does and how to configure it outside the workspace:
[AI agents in the Lab](/en/methodology/documentation/agenti-ai).

### One more data project

```bash
make clone SLUG=giustizia-amministrativa
# or: make clone SLUG=legal-graph  (if private: clone manually)
```

The actual path is in the contract (`workspace.toml`), for example `diritto-legge/giustizia-amministrativa`.

### VS Code

```bash
code dataciviclab.code-workspace   # if present at the root
```

---

## Manual setup (without the workspace Makefile)

If you would rather not use the forwarder:

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -e lab-connectors
pip install -e "toolkit[parquet,dev]"
pip install --no-deps -e dcl-mcp
pip install --no-deps -e "infra/dataset-incubator[dev]"
pip install --no-deps -e "infra/source-observatory[dev]"
pip install -e lab-connectors   # restores the editable install (git dependency of dcl-mcp)
cp infra/dataciviclab/.env.example .env
```

Then clone the repositories you need by hand into the contract paths.

---

## First run (pipeline check)

After `make setup` and cloning a candidate:

```bash
toolkit --help
```

Or, from a data repository:

```bash
cd economia-finanza/open-siope
make check
```

## Legacy script

`scripts/setup.sh` is **deprecated**: its historical paths (`analysis/`, `incubation/`) no
longer match the layout. Use `make setup` / `make clone-core` as above.

## Next steps

- [How to contribute](/en/methodology/documentation/come-contribuire): ways to take part
- <a href="https://github.com/dataciviclab/dataciviclab/blob/main/workspace/README.md" hreflang="it">workspace/README.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a>: details of the workspace contract
- [`good first issue`](https://github.com/dataciviclab/dataciviclab/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22) issues: a first task

---

<p class="dcl-attribution"><small>Source: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/local-setup.md" hreflang="it">dataciviclab/dataciviclab/docs/local-setup.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a> (Italian original, commit b8d9623). Licence: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, LICENSE file in the source repository (© 2026 DataCivicLab)</a>. English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.</small></p>
