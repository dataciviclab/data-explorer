---
title: 'How to contribute to DataCivicLab'
head: '<meta name="description" content="Different ways to take part in the Lab, even without coding skills.">'
toc: true
---

# How to contribute to DataCivicLab

You don't need to be an expert to take part. There are different paths depending on what you want to do.

## You have a civic question to explore

The natural starting point is a [Discussion](https://github.com/orgs/dataciviclab/discussions/new).

Open a Discussion if you want to:

- propose a question about Italian public data
- find out whether there is already a line of work on a topic you care about
- help clarify a question that is already open

You don't need to know how to code. You need to phrase the question well and, if you know it,
point to the relevant public source.

When a Discussion matures into concrete work, an issue is opened in the right repository.
The full flow is in [Dataset / project flow](/en/methodology/documentation/dataset-project-flow).

## You want to contribute to ongoing work

Look through the [open issues](https://github.com/dataciviclab/dataciviclab/issues?q=is%3Aopen+is%3Aissue+label%3A%22good+first+issue%22) labelled `good first issue`.

`good first issue` tasks are small and focused:

- improving docs or guides
- checking a source
- adding a methodology note
- summarising a Discussion

If you would rather work on something closer to the Lab's technical flow,
look at the issues labelled [`core-team`](https://github.com/dataciviclab/dataciviclab/issues?q=is%3Aopen+is%3Aissue+label%3Acore-team):

- reviewing a line of work
- choosing the next output

## You want to work on a dataset project

Active projects are on the [Open Board](https://github.com/orgs/dataciviclab/projects/5).
Public datasets are on [Data Explorer](https://dataciviclab.github.io/data-explorer/).

To contribute to a dataset project:

1. read the README of the project repository
2. look at the open issues in the dedicated repository
3. if there is no dedicated repository yet, start from the linked Discussion

For the local technical setup: <a href="/metodo/documentazione/local-setup" hreflang="it">Local setup <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a>.

## You want to contribute code

If you already code and want to contribute directly to a repository:

### Recommended: one repository at a time

Each dataset project is self-contained. Clone only what you need:

```bash
git clone https://github.com/dataciviclab/<repo>.git
cd <repo>
make setup && make check   # if the repository has a standard Makefile
```

Then fork, branch, PR. Details: <a href="/metodo/documentazione/local-setup" hreflang="it">Local setup <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a>.

### Multi-repo workspace (only if you need it)

For toolkit, incubation or cross-repository work:

```bash
git clone https://github.com/dataciviclab/dataciviclab.git infra/dataciviclab
cp infra/dataciviclab/workspace/{Makefile,workspace.toml,ws.py} .
make clone-core && make setup && make doctor
```

`make contributor` prints the fork/upstream commands for the repositories you have already cloned.

### Manual fork/PR setup

1. **Fork** the repository on GitHub (the `Fork` button)
2. **Clone your fork**
3. **Upstream**: `git remote add upstream https://github.com/dataciviclab/{repo}.git`
4. **Branch**: never work directly on `main`
5. **PR** from your fork to the original repository

Technical setup: <a href="/metodo/documentazione/local-setup" hreflang="it">Local setup <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a>.

## You want to use an AI agent

Claude, OpenCode and other MCP agents connect to the Lab through the
`dataciviclab` server: navigation (`find`/`explore`), queries on published data
(`gcs_query`) and Discussions (`github_*`). You don't need the multi-repo workspace
to take part in chat.

See <a href="/metodo/documentazione/agenti-ai" hreflang="it">AI agents in the Lab <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a>.

## How decisions are made

The Lab is small and decisions are made transparently on GitHub.

- Discussions are for phrasing and clarifying the question
- issues are for turning it into operational work
- PRs are where review happens before every merge

The conversation can start anywhere: Discord, LinkedIn, in private.
The useful record must stay on GitHub.

To understand how the Lab's governance works: [Governance model](/en/methodology/documentation/governance-model).

For issue and PR templates and the code of conduct that apply to every repository: [`.github`](https://github.com/dataciviclab/.github).

---

<p class="dcl-attribution"><small>Source: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/come-contribuire.md" hreflang="it">dataciviclab/dataciviclab/docs/come-contribuire.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a> (Italian original, commit bc46884). Licence: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, LICENSE file in the source repository (© 2026 DataCivicLab)</a>. English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.</small></p>
