#!/usr/bin/env python3
"""Data loader: Elezioni Referendum — risultati dal 1995.

Una consultazione è una **data**, non un anno: nel 2016 si è votato il 17 aprile
e il 4 dicembre. Raggruppando per anno e quesito le due consultazioni venivano
sommate. I mart hanno `data_elezione` nel grano.
"""
import sys

sys.path.insert(0, "src/data")
from _views import mart_rows, write

ANNO_MIN = 1995


def _quota(parte: int, totale: int) -> float:
    return round(parte / totale * 100, 1) if totale else 0


def _valori(r: dict) -> dict:
    elettori, votanti, si, no = (int(r[c] or 0) for c in ("elettori", "votanti", "voti_si", "voti_no"))
    return {"elettori": elettori, "votanti": votanti, "si": si, "no": no,
            "affluenza": _quota(votanti, elettori), "pct_si": _quota(si, si + no)}


# 1. Affluenza e esito per consultazione e quesito
serie = [r for r in mart_rows("elezioni_referendum__mart_serie_quesito")
         if r["anno"] >= ANNO_MIN and r["elettori"]]
trend = [
    {"data": r["data_elezione"], "anno": r["anno"], "quesito": int(r["num_quesito"]), **_valori(r)}
    for r in sorted(serie, key=lambda r: (r["data_elezione"], r["num_quesito"]))
]

# 2. Affluenza per regione (ultima consultazione, primo quesito)
regioni = [r for r in mart_rows("elezioni_referendum__mart_serie_regione") if r["elettori"]]
ultima = max((r["data_elezione"] for r in regioni), default=None)
per_regione = [
    {"regione": r["regione"], **_valori(r)}
    for r in sorted((r for r in regioni if r["data_elezione"] == ultima and r["num_quesito"] == 1),
                    key=lambda r: (-r["elettori"], r["regione"]))
]

if not (trend and per_regione):
    raise RuntimeError("elezioni-referendum: nessuna consultazione in almeno un mart")

write({
    "kpi": {
        "first_year": trend[0]["anno"],
        "last_year": trend[-1]["anno"],
        "tot_referendum": len({(t["data"], t["quesito"]) for t in trend}),
    },
    "trend": trend,
    "per_regione": per_regione,
})
