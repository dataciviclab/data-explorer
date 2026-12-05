#!/usr/bin/env python3
"""Data loader: ISPRA rifiuti urbani — aggregazione per regione."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="ispra_ru_base",
    years=dataset_years("ispra_ru_base", since=2020, until="last_complete"),
    group_cols=["anno", "regione"],
    metric_cols=["totale_ru_tonnellate", "totale_rd_tonnellate"],
    location=get_location("ispra_ru_base"),
)
