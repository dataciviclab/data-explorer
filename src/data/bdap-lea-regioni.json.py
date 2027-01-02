#!/usr/bin/env python3
"""Data loader: BDAP LEA — totale spesa per regione e componenti di costo.

Una sola riga per regione e anno: ente 999, il consolidato regionale, e voce
49999, il totale del Modello LEA. Le altre voci sono gerarchiche o totali
parziali già compresi nel 49999: sommarle tutte moltiplicava la spesa per più
di quattro. Sommare i singoli enti conta due volte gli scambi tra aziende
sanitarie; il consolidato li conta una volta. Le componenti (personale,
consumi, prestazioni, ...) sono quelle della stessa riga.

Resta sul clean perché nessun mart espone il consolidato regionale.
"""
import json
import sys

sys.path.insert(0, "src/data")
from _util import _parquet_refs, get_location
from _views import dataset_years
from lab_connectors.duckdb import safe_connect

COLONNE = [
    "anno_riferimento", "descrizione_regione", "importo_totale",
    "prestazioni_sanitarie", "personale_sanitario", "personale_amministrativo",
    "consumi_sanitari", "servizi_sanitari", "servizi_non_sanitari",
    "ammortamenti", "altri_costi",
]

slug = "bdap_lea"
years = dataset_years(slug, since=2019, until="last_complete")
if not years:
    raise RuntimeError("bdap-lea-regioni: nessun anno disponibile")

parquet_refs = " UNION ALL ".join(
    f"SELECT * FROM read_parquet('{url}')" for url in _parquet_refs(slug, years, get_location(slug)))

# Nessuna SUM: una riga doppia alla fonte raddoppierebbe la regione in silenzio.
with safe_connect() as con:
    rows = con.sql(f"""
        SELECT {", ".join(COLONNE)}
        FROM ({parquet_refs})
        WHERE codice_ente_ssn = '999'
          AND codice_voce_contabile = '49999'
        ORDER BY anno_riferimento, descrizione_regione
    """).fetchall()

if not rows:
    raise RuntimeError("bdap-lea-regioni: nessuna riga di consolidato regionale (ente 999, voce 49999)")
if len({r[:2] for r in rows}) != len(rows):
    raise RuntimeError("bdap-lea-regioni: più righe di consolidato per regione e anno")

json.dump([dict(zip(COLONNE, r)) for r in rows], sys.stdout, ensure_ascii=False)
