#!/usr/bin/env python3
"""Data loader: PNRR Gare — gare d'appalto dei progetti PNRR (Italia Domani).

Legge i mart della pipeline (CIG validi distinti, importi deduplicati per CIG):
`mart_sintesi`, `mart_serie_anno`, `mart_submisura`, `mart_procedura`. Prima
leggeva il clean (318.759 righe) sommando per riga CUP×CIG.
"""
import sys

sys.path.insert(0, "src/data")
from _views import mart_rows, write

ANNO_MIN = 2018


def _data10(value) -> str | None:
    if not value:
        return None
    return value.isoformat()[:10] if hasattr(value, "isoformat") else str(value)[:10]


# KPI totali (mart_sintesi, riga singola)
sintesi = mart_rows("pnrr_gare__mart_sintesi")[0]
kpi = {
    "n_gare": int(sintesi.get("n_gare") or 0),
    "n_progetti": int(sintesi.get("n_cup") or 0),
    "importo_mld": round((sintesi.get("tot_importo_complessivo") or 0) / 1e9, 2),
    "aggiudicato_mld": round((sintesi.get("tot_importo_aggiudicazione") or 0) / 1e9, 2),
    "min_data": _data10(sintesi.get("min_data_pubblicazione")),
    "max_data": _data10(sintesi.get("max_data_pubblicazione")),
}

# Trend gare per anno (con % aggiudicazione)
trend = []
for row in sorted(
    mart_rows("pnrr_gare__mart_serie_anno"),
    key=lambda r: int(r.get("anno") or 0),
):
    anno = row.get("anno")
    if anno is None or int(anno) < ANNO_MIN:
        continue
    importo = round((row.get("tot_importo_complessivo") or 0) / 1e9, 2)
    aggiudicato = round((row.get("tot_importo_aggiudicazione") or 0) / 1e9, 2)
    trend.append(
        {
            "anno": int(anno),
            "n_gare": int(row.get("n_gare") or 0),
            "importo_mld": importo,
            "aggiudicato_mld": aggiudicato,
            "pct_aggiudicazione": round(aggiudicato / importo * 100, 1) if importo > 0 else 0,
        }
    )

# Top 10 submisure per importo. Il clean ripete la stessa descrizione su più codici.
sub_rows = mart_rows(
    "pnrr_gare__mart_submisura",
    select={
        "descrizione_submisura": "descrizione_submisura",
        "n_gare": "n_gare",
        "importo": "tot_importo_complessivo",
        "aggiudicato": "tot_importo_aggiudicazione",
    },
)
per_desc: dict[str, list[float]] = {}
for row in sorted(
    sub_rows,
    key=lambda r: (
        str(r.get("descrizione_submisura") or ""),
        int(r.get("n_gare") or 0),
        r.get("importo") or 0,
        r.get("aggiudicato") or 0,
    ),
):
    desc = row.get("descrizione_submisura")
    if not desc:
        continue
    acc = per_desc.setdefault(desc, [0, 0.0, 0.0])
    acc[0] += int(row.get("n_gare") or 0)
    acc[1] += row.get("importo") or 0
    acc[2] += row.get("aggiudicato") or 0

per_submisura = [
    {
        "submisura": desc,
        "n_gare": int(acc[0]),
        "importo_mln": round(acc[1] / 1e6, 1),
        "aggiudicato_mln": round(acc[2] / 1e6, 1),
    }
    for desc, acc in per_desc.items()
]
per_submisura.sort(key=lambda r: (-r["importo_mln"], r["submisura"]))
per_submisura = per_submisura[:10]

# Mix procedura: come prima, escluse le righe senza procedura ('NON DICHIARATA').
proc_rows = mart_rows(
    "pnrr_gare__mart_procedura",
    select={
        "procedura": "descrizione_procedura_aggiudicazione",
        "n_gare": "n_gare",
    },
)
per_procedura = [
    {"procedura": row["procedura"], "n_gare": int(row.get("n_gare") or 0)}
    for row in proc_rows
    if row.get("procedura") and row["procedura"] != "NON DICHIARATA"
    and int(row.get("n_gare") or 0) > 0
]
per_procedura.sort(key=lambda r: (-r["n_gare"], r["procedura"]))

write(
    {
        "kpi": kpi,
        "trend": trend,
        "per_submisura": per_submisura,
        "per_procedura": per_procedura,
    }
)
