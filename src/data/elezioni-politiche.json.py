#!/usr/bin/env python3
"""Data loader: Elezioni Politiche — risultati 1948-2022.

Singolo file parquet (2022) con tutti i dati storici. Aggrega affluenza,
top liste e tendenze per camera/senato.
"""
import sys; sys.path.insert(0, "src/data")
from _util import get_location, _parquet_exists, _parquet_refs
from lab_connectors.duckdb import safe_connect
from _views import mart_urls
import json

slug = "elezioni_politiche"
year = 2022

location = get_location(slug)
if not _parquet_exists(slug, year, location):
    json.dump({"error": "parquet not found"}, sys.stdout)
    sys.exit(0)

url = _parquet_refs(slug, [year], location)[0]

# Mart delle liste: 1.300 righe, stessa semantica del clean (verificato).
mart_liste = ", ".join(
    "'" + u + "'" for u in mart_urls("elezioni_politiche__mart_voti_per_lista")
)

with safe_connect() as con:
    # 1. Affluenza per anno e camera/senato
    # `elettori_totali` è ripetuto per ogni lista dello stesso comune: il totale
    # è la somma dei MAX per comune, non il MAX della colonna. Con il MAX diretto
    # il 1948 risultava 1,0M di elettori invece di 29,0M.
    affluenza = con.sql(f"""
        WITH per_comune AS (
            SELECT EXTRACT(YEAR FROM data_elezione)::INT AS anno,
                   camera_senato,
                   circoscrizione,
                   comune,
                   MAX(elettori_totali) AS e,
                   MAX(votanti_totali) AS v
            FROM read_parquet('{url}')
            WHERE elettori_totali > 0 AND votanti_totali > 0 AND comune IS NOT NULL
            GROUP BY 1, 2, 3, 4
        )
        SELECT anno, camera_senato, SUM(e) AS elettori, SUM(v) AS votanti
        FROM per_comune
        GROUP BY 1, 2
        ORDER BY 1, 2
    """).fetchall()

    trend_affluenza = [
        {"anno": int(r[0]), "camera_senato": r[1],
         "elettori": int(r[2]), "votanti": int(r[3]),
         "affluenza": round(int(r[3]) / int(r[2]) * 100, 1) if int(r[2]) > 0 else 0}
        for r in affluenza
    ]

    # 2. Top 10 liste per elezione (solo Camera) — dal mart: 1.300 righe
    # invece di una scansione da 26 MB del clean. Verificato: i totali per
    # lista coincidono (1948, 2018, 2022).
    liste = con.sql(f"""
        WITH ranked AS (
            SELECT anno, lista, tot_voti_lista,
                   ROW_NUMBER() OVER (PARTITION BY anno ORDER BY tot_voti_lista DESC) AS rk
            FROM read_parquet([{mart_liste}])
            WHERE camera_senato = 'C' AND lista IS NOT NULL AND tot_voti_lista > 0
        )
        SELECT anno, lista, tot_voti_lista FROM ranked WHERE rk <= 10
        ORDER BY anno, tot_voti_lista DESC
    """).fetchall()

    per_lista = [
        {"anno": int(r[0]), "lista": r[1], "voti": int(r[2])}
        for r in liste
    ]

    # 3. Affluenza per circoscrizione (ultime elezioni)
    # Stessa trappola del trend: `MAX` prendeva l'elettorato di un singolo
    # comune, non quello della circoscrizione. Qui si somma per comune
    # dell'**ultima** elezione.
    circ = con.sql(f"""
        WITH per_comune AS (
            SELECT circoscrizione, comune,
                   MAX(elettori_totali) AS e, MAX(votanti_totali) AS v
            FROM read_parquet('{url}')
            WHERE EXTRACT(YEAR FROM data_elezione) = (
                    SELECT MAX(EXTRACT(YEAR FROM data_elezione)) FROM read_parquet('{url}')
                    WHERE camera_senato = 'C')
              AND elettori_totali > 0 AND votanti_totali > 0
              AND camera_senato = 'C' AND comune IS NOT NULL
            GROUP BY 1, 2
        )
        SELECT circoscrizione, SUM(e) AS elettori, SUM(v) AS votanti
        FROM per_comune
        GROUP BY 1
        ORDER BY 2 DESC
        LIMIT 15
    """).fetchall()

    per_circoscrizione = [
        {"circoscrizione": r[0], "elettori": int(r[1]), "votanti": int(r[2]),
         "affluenza": round(int(r[2]) / int(r[1]) * 100, 1) if int(r[1]) > 0 else 0}
        for r in circ
    ]

    # KPI
    tot_anni = len(set(int(r[0]) for r in affluenza))
    first = min(int(r[0]) for r in affluenza) if affluenza else 0
    last = max(int(r[0]) for r in affluenza) if affluenza else 0
    last_aff = next((r for r in trend_affluenza if r["anno"] == last and r["camera_senato"] == "C"), None)
    first_aff = next((r for r in trend_affluenza if r["anno"] == first and r["camera_senato"] == "C"), None)

json.dump({
    "kpi": {
        "tot_anni": tot_anni,
        "first": first, "last": last,
        "affluenza_first": first_aff["affluenza"] if first_aff else 0,
        "affluenza_last": last_aff["affluenza"] if last_aff else 0,
    },
    "trend_affluenza": trend_affluenza,
    "per_lista": per_lista,
    "per_circoscrizione": per_circoscrizione,
}, sys.stdout, ensure_ascii=False)
