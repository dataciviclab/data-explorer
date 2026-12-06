#!/usr/bin/env python3
"""Data loader: BDAP Spese Stato — previsioni definitive per amministrazione e missione.

Singolo file parquet multi-anno (2008-2025)."""
import sys; sys.path.insert(0, "src/data")
from _util import get_location, single_file_ref
from lab_connectors.duckdb import safe_connect
import json

slug = "bdap_spese_stato"
loc = get_location(slug)
url = single_file_ref(slug, loc)
if not url:
    json.dump([], sys.stdout)
    sys.exit(0)

# Determinismo (U-02, come #327): `missione` chiude l'ordinamento (prima più
# missioni dello stesso macroaggregato uscivano in ordine arbitrario) e le
# somme DOUBLE seguono un ordine fisso, per valore assoluto crescente (prima i
# piccoli, l'ordine che perde meno precisione): con la scansione parallela
# l'ordine degli addendi cambiava le ultime cifre. Nessun arrotondamento.
with safe_connect() as con:
    rows = con.sql(f"""
        SELECT esercizio_finanziario, macroaggregato, missione,
               SUM(previsioni_definitive_cp ORDER BY ABS(previsioni_definitive_cp), previsioni_definitive_cp) AS spesa_cp,
               SUM(previsioni_definitive_cs ORDER BY ABS(previsioni_definitive_cs), previsioni_definitive_cs) AS spesa_cs
        FROM read_parquet('{url}')
        GROUP BY esercizio_finanziario, macroaggregato, missione
        ORDER BY esercizio_finanziario, macroaggregato, missione
    """).fetchall()

data = [
    {"anno": int(r[0]), "macroaggregato": r[1], "missione": r[2],
     "spesa_cp": float(r[3]) if r[3] else 0,
     "spesa_cs": float(r[4]) if r[4] else 0}
    for r in rows
]

json.dump(data, sys.stdout, ensure_ascii=False)
