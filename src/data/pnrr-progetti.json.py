#!/usr/bin/env python3
"""Data loader: PNRR Progetti — stato di avanzamento dei progetti PNRR.

Legge i mart della pipeline: `mart_sintesi`, `mart_stato_avanzamento`,
`mart_missione` e `mart_composizione_fase_iter`. Prima leggeva il clean
(291.398 righe) con SQL e somme ordinate per determinismo.
"""
import sys
from decimal import ROUND_HALF_UP, Decimal

sys.path.insert(0, "src/data")
from _views import mart_rows, write


def _round1(value: float) -> float:
    """Arrotondamento SQL (half-up) come il ROUND(x, 1) del clean."""
    return float(Decimal(str(value)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))

# KPI totali (mart_sintesi, riga singola)
sintesi = mart_rows("pnrr_progetti__mart_sintesi")[0]
kpi = {
    "n_progetti": int(sintesi.get("n_progetti") or 0),
    "n_cup": int(sintesi.get("n_cup") or 0),
    "fin_mld": round((sintesi.get("tot_fin_totale") or 0) / 1e9, 2),
    "fin_pnrr_mld": round((sintesi.get("tot_fin_pnrr") or 0) / 1e9, 2),
}

# Progetti per stato
per_stato = [
    {
        "stato": row["stato_avanzamento"],
        "n": int(row.get("n_progetti") or 0),
        "fin_mld": _round1((row.get("tot_fin_totale") or 0) / 1e9),
    }
    for row in mart_rows(
        "pnrr_progetti__mart_stato_avanzamento",
        select={
            "stato_avanzamento": "stato_avanzamento",
            "n_progetti": "n_progetti",
            "tot_fin_totale": "tot_fin_totale",
        },
    )
    if row.get("stato_avanzamento")
]
per_stato.sort(key=lambda r: (-r["n"], r["stato"]))

# Progetti per missione: il mart è per missione × componente, la vista aggrega
# sul solo binomio missione — descrizione.
missioni_rows = mart_rows(
    "pnrr_progetti__mart_missione",
    select={
        "missione": "missione",
        "descrizione_missione": "descrizione_missione",
        "n_progetti": "n_progetti",
        "tot_fin_totale": "tot_fin_totale",
    },
)
per_missione_map: dict[str, list[float]] = {}
for row in sorted(
    missioni_rows,
    key=lambda r: (
        str(r.get("missione") or ""),
        str(r.get("descrizione_missione") or ""),
        int(r.get("n_progetti") or 0),
        r.get("tot_fin_totale") or 0,
    ),
):
    if not row.get("missione"):
        continue
    label = f"{row['missione']} — {row.get('descrizione_missione') or ''}"
    acc = per_missione_map.setdefault(label, [0, 0.0])
    acc[0] += int(row.get("n_progetti") or 0)
    acc[1] += row.get("tot_fin_totale") or 0

per_missione = [
    {
        "missione": label,
        "n": int(acc[0]),
        "fin_mld": _round1(acc[1] / 1e9),
    }
    for label, acc in per_missione_map.items()
]
per_missione.sort(key=lambda r: (-r["fin_mld"], r["missione"]))

# Progetti per fase iter
per_fase = [
    {
        "fase": row["fase_iter"],
        "n": int(row.get("n_progetti") or 0),
        "fin_mld": _round1((row.get("tot_fin_totale") or 0) / 1e9),
    }
    for row in mart_rows(
        "pnrr_progetti__mart_composizione_fase_iter",
        select={
            "fase_iter": "fase_iter",
            "n_progetti": "n_progetti",
            "tot_fin_totale": "tot_fin_totale",
        },
    )
    if row.get("fase_iter")
]
per_fase.sort(key=lambda r: (-r["n"], r["fase"]))

write(
    {
        "kpi": kpi,
        "per_stato": per_stato,
        "per_missione": per_missione,
        "per_fase": per_fase,
    }
)
