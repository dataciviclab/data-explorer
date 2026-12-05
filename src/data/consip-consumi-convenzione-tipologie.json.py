#!/usr/bin/env python3
"""Data loader: Consip Consumi Convenzione — spesa per tipologia amministrazione."""
import sys; sys.path.insert(0, "src/data")
from _util import load_dataset, get_location
from _views import dataset_years

load_dataset(
    slug="consip_consumi_convenzione",
    years=dataset_years("consip_consumi_convenzione", since=2024, until="last_complete"),
    group_cols=["anno_riferimento", "tipologia_amministrazione"],
    metric_cols=["valore_economico_consumi", "numero_ordini_con_consumi"],
    location=get_location("consip_consumi_convenzione"),
)
