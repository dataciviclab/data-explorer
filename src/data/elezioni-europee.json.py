#!/usr/bin/env python3
"""Data loader: Elezioni Europee — risultati 1979-2024.

Legge i mart della pipeline (multi-anno, flat): `mart_partecipazione`
(anno × circoscrizione, elettori/votanti corretti con MAX per comune) e
`mart_voti_per_lista` (anno × lista). Prima leggeva il clean (1,19 M righe)
per produrre le stesse poche righe di grafico.
"""

import sys

sys.path.insert(0, "src/data")
from _views import group_rows, mart_rows, write

TOP_LISTE = 10

partecipazione = mart_rows(
    "elezioni_europee__mart_partecipazione",
    select={
        "anno": "anno",
        "circoscrizione": "circoscrizione",
        "elettori": "elettori",
        "votanti": "votanti",
    },
)


def _affluenza(row: dict, elettori: str = "elettori", votanti: str = "votanti") -> float:
    return round(row[votanti] / row[elettori] * 100, 1) if row.get(elettori) else 0


# 1. Affluenza per anno
trend = group_rows(
    partecipazione,
    by=["anno"],
    metrics={"elettori": "sum", "votanti": "sum"},
    sort_by="anno",
)
for row in trend:
    row["affluenza"] = _affluenza(row)

# 2. Top liste per elezione
liste = mart_rows(
    "elezioni_europee__mart_voti_per_lista",
    select={"anno": "anno", "lista": "lista", "voti": "tot_voti_lista"},
)
per_anno: dict[int, list[dict]] = {}
for row in liste:
    per_anno.setdefault(row["anno"], []).append(row)

per_lista = []
for anno in sorted(per_anno):
    classifica = sorted(per_anno[anno], key=lambda r: r["voti"], reverse=True)
    per_lista.extend(classifica[:TOP_LISTE])

# 3. Affluenza per circoscrizione nell'ultima elezione
ultimo_anno = max((row["anno"] for row in partecipazione), default=None)
per_circoscrizione = [
    {
        "circoscrizione": row["circoscrizione"],
        "elettori": row["elettori"],
        "votanti": row["votanti"],
        "affluenza": _affluenza(row),
    }
    for row in sorted(
        (r for r in partecipazione if r["anno"] == ultimo_anno),
        key=lambda r: r["elettori"],
        reverse=True,
    )
]

# KPI
first = trend[0] if trend else None
last = trend[-1] if trend else None

write(
    {
        "kpi": {
            "first_year": first["anno"] if first else 0,
            "last_year": last["anno"] if last else 0,
            "affluenza_first": first["affluenza"] if first else 0,
            "affluenza_last": last["affluenza"] if last else 0,
        },
        "trend": trend,
        "per_lista": per_lista,
        "per_circoscrizione": per_circoscrizione,
    }
)
