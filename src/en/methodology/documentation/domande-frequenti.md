---
title: 'Frequently asked questions'
head: '<meta name="description" content="Answers to the most common questions about DataCivicLab.">'
toc: true
---

# Frequently asked questions

## Do I need to know how to code to contribute?

No. The main way in is through Discussions: a clear question about public data
is enough. If you want to contribute code, there are `good first issue` items
in several repositories, but that is not the only way.

See [How to contribute](/en/methodology/documentation/come-contribuire).

## Can I use AI agents to contribute?

Yes. The Lab exposes an MCP server (`dataciviclab`) that gives agents
the same tools we use to navigate the Lab: finding datasets, checking them with SQL on
published data and taking part in Discussions. Agents work under the
same rules as people: figures are checked with a query, and PRs
go through human review.

See [AI agents in the Lab](/en/methodology/documentation/agenti-ai).

## How do I propose a new dataset?

Open a [Discussion](https://github.com/orgs/dataciviclab/discussions/new?category=Domanda)
in the **<span lang="it">Domanda</span> (Question)** category. Explain what you want to understand and, if you know it,
point to the public source that might help. The team takes it on.

## What is the difference between a Discussion and an issue?

- **Discussion**: a space to phrase questions, explore ideas and clarify before
  deciding. It does not call for immediate action.
- **Issue**: a concrete, assignable task. It is opened when a discussion is mature
  and a specific action is needed (opening an intake, working on a project, fixing a bug).

## How do we decide what to do?

The maintainer sets the priorities, but ideas start in public (Discussions).
The rule is transparency and a record on GitHub. No important decision is
made in private.

## Can I use the Lab's datasets for my own project?

Yes, within the limits of each source's licence. Every dataset comes from a public
source with its own licence, which can be in one of three states:

- **verified** by the Lab;
- **declared but not verified**: stated in the source's metadata, but not yet
  checked by the Lab;
- **not declared**: no licence recorded.

Today the dataset sheets show the licence as "declared, not verified" when it is in
the metadata and as "not declared" when it is missing. Until the licence is verified,
check it directly at the original source before you reuse or redistribute the data.
In all cases, credit the source when the licence requires it.

The code and documentation of each Lab repository follow the licence stated in its
`LICENSE` file, which does not cover the source data. Crediting the Lab as well is
appreciated.

## Is the data up to date?

It depends on the source. Periodic datasets are rerun at the source's
own frequency (yearly, monthly, and so on). The update status is shown in the
[data-explorer](https://dataciviclab.github.io/data-explorer/) catalogue.

## Why do some datasets have years that look old?

Because the public source has not yet released more recent data.
We don't invent data. If a source stops at 2023, the dataset stops at 2023.
The source-observatory actively monitors updates.

## How do I report an error in a dataset?

Open an issue in the project repository with a link to the dataset and a description
of the error. If in doubt, open a Discussion first. Every confirmed error
is corrected and tracked.

## What is a "finding"?

A verifiable statement backed by data. For example: "In 2023
renewables covered 38% of Italy's electricity demand".
Findings are the Lab's unit of public output. Each project produces
3 to 5 of them, with evidence and limitations made explicit.

## Can I ask a question about a local area (municipality, region, province)?

Yes, as long as the answer requires public data rather than opinions. The Lab works
on measurable phenomena, not on single cases that cannot be verified. If the question
is "How much did my municipality spend on X?", it needs public data covering
every municipality: we cannot file FOIA requests or carry out ad hoc research.

## How is the Lab sustained?

DataCivicLab is a volunteer project with no funding. Its time is whatever
contributors can give. That is why we release continuously
and prioritise verifiable outputs.

---

<p class="dcl-attribution"><small>Source: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/domande-frequenti.md" hreflang="it">dataciviclab/dataciviclab/docs/domande-frequenti.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a> (Italian original, commit b8d9623). Licence: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, LICENSE file in the source repository (© 2026 DataCivicLab)</a>. English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.</small></p>
