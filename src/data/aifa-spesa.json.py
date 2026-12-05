#!/usr/bin/env python3
"""Data loader: AIFA spesa farmaceutica — per regione e classe ATC1."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="aifa_spesa_consumo",
    years=dataset_years("aifa_spesa_consumo", since=2018, until="last_complete"),
    group_cols=["anno", "regione", "descrizione_atc1"],
    metric_cols=["numero_confezioni_convenzionata", "spesa_convenzionata"],
    location=get_location("aifa_spesa_consumo"),
)
