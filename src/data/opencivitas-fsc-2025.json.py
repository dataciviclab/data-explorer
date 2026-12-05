#!/usr/bin/env python3
"""Data loader: OpenCivitas FSC — fondo solidarietà comunale per comune (dal 2017)."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="opencivitas_fsc_rso",
    years=dataset_years("opencivitas_fsc_rso", since=2017, until="last_complete"),
    group_cols=["anno", "regione", "comune", "provincia", "popolazione"],
    metric_cols=["capacita_fiscale", "fondo_perequativo", "dotazione_finale_fsc",
                 "imu_tasi_standard", "totale_risorse_storiche"],
    where="regione != 'ITALIA' AND provincia IS NOT NULL AND provincia != ''",
    location=get_location("opencivitas_fsc_rso"),
)
