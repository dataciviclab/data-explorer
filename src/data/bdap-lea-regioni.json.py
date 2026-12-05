#!/usr/bin/env python3
"""Data loader: BDAP LEA — totale spesa per regione."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="bdap_lea",
    years=dataset_years("bdap_lea", since=2019, until="last_complete"),
    group_cols=["anno_riferimento", "descrizione_regione"],
    metric_cols=[
        "importo_totale",
        "prestazioni_sanitarie",
        "personale_sanitario",
        "personale_amministrativo",
        "consumi_sanitari",
        "servizi_sanitari",
        "servizi_non_sanitari",
        "ammortamenti",
        "altri_costi",
    ],
    where="codice_ente_ssn not in ('000', '999')",
    location=get_location("bdap_lea"),
)
