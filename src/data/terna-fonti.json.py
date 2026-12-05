#!/usr/bin/env python3
"""Data loader: Terna capacità rinnovabile — potenza netta per fonte e regione."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="terna_capacita_rinnovabile",
    years=dataset_years("terna_capacita_rinnovabile", since=2015, until="last_complete"),
    group_cols=["anno", "fonti", "regione"],
    metric_cols=["potenza_mw"],
    where="tipo_capacita = 'Netta'",
    location=get_location("terna_capacita_rinnovabile"),
)
