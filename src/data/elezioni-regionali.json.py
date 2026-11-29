#!/usr/bin/env python3
"""Data loader: Elezioni Regionali — affluenza e liste per regione.

Legge i mart della pipeline (multi-anno, flat): `mart_partecipazione`
(anno × regione, elettori/votanti corretti con MAX per comune) e
`mart_voti_per_lista` (anno × lista).

Prima leggeva il clean e prendeva **una riga arbitraria per regione**: la
pagina mostrava l'affluenza di un singolo comune come se fosse quella della
regione (Piemonte 2024: 71,3% invece di 55,3%).
"""

import sys

sys.path.insert(0, "src/data")
from _views import mart_rows, write

TOP_LISTE = 5

partecipazione = mart_rows(
    "elezioni_regionali__mart_partecipazione",
    select={
        "anno": "anno",
        "regione": "regione",
        "elettori": "elettori",
        "votanti": "votanti",
    },
)

# 1. Ultima elezione disponibile per ogni regione
ultima: dict[str, dict] = {}
for row in partecipazione:
    if row["anno"] is None or row["regione"] is None:
        continue
    corrente = ultima.get(row["regione"])
    if corrente is None or row["anno"] > corrente["anno"]:
        ultima[row["regione"]] = row

per_regione = [
    {
        "regione": row["regione"],
        "anno": row["anno"],
        "elettori": row["elettori"],
        "votanti": row["votanti"],
        "affluenza": round(row["votanti"] / row["elettori"] * 100, 1)
        if row["elettori"]
        else 0,
    }
    for row in sorted(ultima.values(), key=lambda r: r["elettori"], reverse=True)
]

# 2. Top liste per elezione
liste = mart_rows(
    "elezioni_regionali__mart_voti_per_lista",
    select={"anno": "anno", "lista": "lista", "voti": "tot_voti_lista"},
)
per_anno: dict[int, list[dict]] = {}
for row in liste:
    per_anno.setdefault(row["anno"], []).append(row)

per_lista = []
for anno in sorted(per_anno):
    classifica = sorted(per_anno[anno], key=lambda r: r["voti"], reverse=True)
    per_lista.extend(classifica[:TOP_LISTE])

# KPI
anni = [row["anno"] for row in partecipazione if row["anno"] is not None]
# Affluenza ponderata sugli elettori delle regioni coperte: la media semplice
# tra regioni sovrappesa i piccoli elettorati (Molise come Lombardia).
elettori_coperti = sum(r["elettori"] for r in per_regione)
votanti_coperti = sum(r["votanti"] for r in per_regione)
aff_media = (
    round(votanti_coperti / elettori_coperti * 100, 1) if elettori_coperti else 0
)

write(
    {
        "kpi": {
            "tot_regioni": len(per_regione),
            "first_year": min(anni) if anni else 0,
            "last_year": max(anni) if anni else 0,
            "aff_media": aff_media,
            "elettori_coperti": elettori_coperti,
        },
        "per_regione": per_regione,
        "per_lista": per_lista,
    }
)
