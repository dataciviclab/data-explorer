#!/usr/bin/env python3
"""Data loader: ISTAT Housing Crowding — densità abitativa per anno e titolo godimento.

Legge solo le righe di totale, con le stesse condizioni di
`mart_crowding_tenure_italy`. Per «Totale famiglie» la fonte pubblica anche le
righe per tipo di nucleo, reddito, età e istruzione: farne la media semplice non
dà l'indice delle famiglie italiane. Il valore giusto è la riga di totale.

Resta sul clean perché il mart ha solo affitto e proprietà.
"""
import json, sys
sys.path.insert(0, "src/data")
from _util import get_location, single_file_ref
from lab_connectors.duckdb import safe_connect

slug = "istat_housing_crowding"
location = get_location(slug)
url = single_file_ref(slug, location)
if not url:
    raise RuntimeError(f"housing-crowding: parquet non trovato per {slug}")

with safe_connect() as con:
    rows = con.sql(f"""
        SELECT anno, titolo_godimento, componenti_per_100mq
        FROM read_parquet('{url}')
        WHERE titolo_godimento IS NOT NULL
          AND ref_area_codice = 'IT'
          AND numero_componenti_nucleo = 99
          AND tipologia_nucleo_codice = '99'
          AND numero_figli = 9
          AND numero_anziani = 9
          AND quintile_reddito_codice = '9'
          AND sesso_percettore_principale_codice = '9'
          AND eta_percettore_principale_codice = '9'
          AND titolo_studio_percettore_codice = '99'
          AND condizione_professionale_percettore_codice = '99'
        ORDER BY anno, titolo_godimento
    """).fetchall()

if not rows:
    raise RuntimeError("housing-crowding: nessuna riga di totale con i codici attesi")
if len({(r[0], r[1]) for r in rows}) != len(rows):
    raise RuntimeError("housing-crowding: più righe di totale per anno e titolo di godimento")

data = [
    {"anno": int(r[0]), "titolo_godimento": r[1],
     "componenti_per_100mq": float(r[2])}
    for r in rows
]

json.dump(data, sys.stdout, ensure_ascii=False)
