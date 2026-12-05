#!/usr/bin/env python3
"""Data loader: Pensioni PA — per microqualifica, regione e anno.

File parquet per anno (2017-2025)."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="pensioni_pa_dag",
    years=dataset_years("pensioni_pa_dag", since=2017, until="last_complete"),
    group_cols=["anno", "regione", "descrizione_microqualifica"],
    metric_cols=["numero_partite", "importi_mensili_pagati_eur"],
    location=get_location("pensioni_pa_dag"),
)
