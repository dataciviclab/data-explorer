---
title: 'Glossary'
head: '<meta name="description" content="Key terms and concepts of DataCivicLab, from the funnel to the pipeline layers.">'
toc: true
---

# Glossary

Terms that come up in the Lab's documents and discussions.

---

**Analysis**
: Public output of a dataset. Public datasets can be explored on
[data-explorer](https://dataciviclab.github.io/data-explorer/).

**Candidate**
: A dataset being incubated in `dataset-incubator`. It has a `dataset.yml`, cleaning
and transformation SQL, and produces RAW → CLEAN → MART outputs. It goes through a review
before publication.

**Civic question**
: The entry point of the funnel. A question about a public phenomenon
(for example "Why do court cases take longer in Sicily?") that drives the search
for data and the work that follows. Anyone can open one.

**CLEAN**
: Second layer of the pipeline. Normalised data, with consistent types, standardised
values and nulls handled. Ready for cross-dataset queries.

**Dataset**
: A public data source brought into the Lab. It can be a CSV file, an API or an SDMX dataflow.
Each dataset has a contract (`dataset.yml`) that defines its source, frequency and schema.

**Finding**
: A verifiable statement backed by data. For example: "In 2023 renewables
covered 38% of Italy's electricity demand". Findings are the Lab's unit
of output.

**Funnel**
: The path from a civic question to a public output:
`Question → Scouting → Incubation → Exploration`. It is not rigid: not every
question gets to the end.

**Incubation**
: The stage in which a validated source becomes a technical candidate. It includes writing
the contract (`dataset.yml`) and the cleaning SQL, and the first run of the pipeline.

**Intake**
: The step from a scouted source to an open candidate. It is formalised with an issue in
`dataset-incubator` using the intake template.

**Layer**
: Each stage of the pipeline: RAW (original data), CLEAN (normalised),
MART (aggregated for use). Each layer is a Parquet file on GCS with a documented schema.

**MART**
: Third layer of the pipeline. Aggregated data, ready for direct use.
Each MART serves a specific use (for example time series, rankings, distributions).

**Pipeline**
: The automated RAW → CLEAN → MART flow. Run by the toolkit and configured by
`dataset.yml`. Reproducible and versioned.

**RAW**
: First layer of the pipeline. A faithful copy of the original file, with minimal
transformations (encoding, delimiter). Values are not changed.

**Scouting**
: The stage in which a public source is checked. The source is located, downloaded and assessed for
usability. If usable, an intake is opened. If not, the reasons are explained.

**Source-check**
: The source-observatory workflow that checks whether a public source deserves an intake.
It returns an outcome: `go intake`, `watchlist` or `no-go`.

**Toolkit**
: The software engine that runs the pipeline. It reads `dataset.yml`, runs the
cleaning and transformation steps, and produces the Parquet files on GCS.

---

<p class="dcl-attribution"><small>Source: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/glossario.md" hreflang="it">dataciviclab/dataciviclab/docs/glossario.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a> (Italian original, commit bc46884). Licence: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, LICENSE file in the source repository (© 2026 DataCivicLab)</a>. English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.</small></p>
