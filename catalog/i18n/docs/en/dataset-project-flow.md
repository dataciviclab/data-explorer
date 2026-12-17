---
title: Dataset / project flow
description: How the Lab turns a civic question into public data, from scouting to publication.
source_commit: 996a7c4de21e2f1dd9175837d9c1e8d093007eab
source_sha256: 7f617cba8e69c9a3942a5326bb319733e9f6bfeaf9658a54e60532f314612ae0
---

# Dataset / project flow

How the Lab turns a civic question into public data.

## At a glance

```text
QUESTION → SCOUTING → INCUBATION → EXPLORATION
```

It is not a rigid chain: not every question reaches exploration.

## Who does what

- **`dataciviclab`**: public hub for Discussions, projects and orientation
- **`source-observatory`**: scouting and checking of sources
- **`dataset-incubator`**: technical home for the contract (`dataset.yml`, SQL),
  the pipeline and the catalogue (`registry.json`)
- **`toolkit`**: the RAW → CLEAN → MART engine
- **`data-explorer`**: interactive data catalogue of the cleaned datasets

---

## Step 1: Question

The way into the funnel is a **civic question**, not a dataset.

Open a **Discussion in the <span lang="it">Domanda</span> (Question) category** in `dataciviclab` with your
question about a phenomenon: "Why do court cases take longer in Sicily?",
"How much does healthcare cost households?", "Is Italy's renewable
capacity growing fast enough?"

The Question is the public point of entry. The team takes it on and
replies with progress updates.

---

## Step 2: Scouting

The team checks whether there is data that can answer it.

Repository: `source-observatory`
Workflow: `source-check`

Possible outcomes:
- **`go intake`**: source found, scope clear. A technical issue is opened
  in `dataset-incubator` and scouting continues.
- **`watchlist`**: promising but not yet accessible.
- **`no-go`**: data not found or not usable. The team explains why
  in the Question.

---

## Step 3: Incubation → Exploration

### Incubation (dataset-incubator + toolkit)

The source becomes a technical candidate: `dataset.yml`, `sql/clean.sql`,
`sql/mart.sql`. The toolkit runs **RAW → CLEAN → MART** (three layers) and
produces validated Parquet files.

Once published on GCS (`gs://dataciviclab-clean/{slug}/`), the dataset
is ready to use.

### Exploration (data-explorer)

The dataset is published in the interactive data catalogue:
[data-explorer](https://dataciviclab.github.io/data-explorer/).

The `published` stage in the `registry.json` of `dataset-incubator` triggers
publication on the Explorer.

### Dedicated project (optional)

For lines of work that grow beyond a single dataset, a dedicated
repository is opened (for example `open-siope`, `eurostat`). A sheet in
`dataciviclab/projects/` keeps the link with the hub.

---

## Typical path

```text
Question → Scouting → Incubation → Exploration
```
