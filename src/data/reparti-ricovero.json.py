#!/usr/bin/env python3
"""Data loader: reparti di ricovero — posti letto per disciplina e regione.

I posti letto si sommano, la degenza media no: è un rapporto già calcolato per
ogni reparto. Qui è la media pesata per i dimessi, e il peso esce insieme al
valore perché la pagina possa aggregare ancora per disciplina.

`num_dimessi` è testo con il punto delle migliaia («2.433»).
"""
import json, sys
sys.path.insert(0, "src/data")
from _util import get_location, single_file_ref
from lab_connectors.duckdb import safe_connect

slug = "reparti_ricovero"
url = single_file_ref(slug, get_location(slug))
if not url:
    raise RuntimeError(f"reparti-ricovero: parquet non trovato per {slug}")

# ORDER BY dentro SUM: la somma DOUBLE non dipende dall'ordine di lettura.
with safe_connect() as con:
    rows = con.sql(f"""
        WITH reparti AS (
            SELECT *, TRY_CAST(REPLACE(TRIM(num_dimessi), '.', '') AS BIGINT) AS dimessi
            FROM read_parquet('{url}')
        ), pesati AS (
            SELECT *,
                   CASE WHEN degenza_media_ordinaria IS NOT NULL AND dimessi > 0
                        THEN dimessi END AS peso
            FROM reparti
        )
        SELECT regione, disciplina, tipo_struttura,
               SUM(posti_letto_degenza_ordinaria),
               SUM(posti_letto_day_hospital),
               SUM(posti_letto_day_surgery),
               SUM(posti_letto_utilizzati),
               SUM(degenza_media_ordinaria * peso ORDER BY degenza_media_ordinaria * peso) / SUM(peso),
               COALESCE(SUM(peso), 0),
               COUNT(*) FILTER (WHERE TRIM(num_dimessi) <> '' AND dimessi IS NULL)
        FROM pesati
        GROUP BY regione, disciplina, tipo_struttura
        ORDER BY regione, disciplina, tipo_struttura
    """).fetchall()

if not rows:
    raise RuntimeError("reparti-ricovero: nessun reparto nel parquet")
if any(r[9] for r in rows):
    raise RuntimeError("reparti-ricovero: num_dimessi con valori non numerici")

COLONNE = [
    "regione", "disciplina", "tipo_struttura",
    "posti_letto_degenza_ordinaria", "posti_letto_day_hospital",
    "posti_letto_day_surgery", "posti_letto_utilizzati",
    "degenza_media_ordinaria", "dimessi",
]
json.dump([
    {c: int(v) if c.startswith("posti_letto") and v is not None else v
     for c, v in zip(COLONNE, [*r[:8], int(r[8])])}
    for r in rows
], sys.stdout, ensure_ascii=False)
