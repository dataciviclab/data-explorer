#!/usr/bin/env python3
"""Data loader: PNRR Pagamenti — stato dei pagamenti dei progetti PNRR.

Legge i mart della pipeline: `mart_sintesi` (KPI), `mart_submisura` (per
submisura) e `mart_composizione_fonte` (14 fonti, incluso PNRR). Prima leggeva
il clean (445.914 righe) e la composizione fonti ometteva PNRR.
"""
import sys

sys.path.insert(0, "src/data")
from _views import mart_rows, write

# KPI totali (mart_sintesi, riga singola)
sintesi = mart_rows("pnrr_pagamenti__mart_sintesi")[0]
fin_mld = round((sintesi.get("tot_finanziamento") or 0) / 1e9, 2)
pag_mld = round((sintesi.get("tot_pagamenti") or 0) / 1e9, 2)
kpi = {
    "n_progetti": int(sintesi.get("n_progetti_con_pagamenti") or 0),
    "fin_mld": fin_mld,
    "pag_mld": pag_mld,
    "pag_pnrr_mld": round((sintesi.get("tot_pagamenti_pnrr") or 0) / 1e9, 2),
    "pct_erogata": round(pag_mld / fin_mld * 100, 1) if fin_mld > 0 else 0,
}

# Finanziamento vs Pagamento per submisura (top 10).
# Il clean ripeteva la stessa descrizione su più codici: si somma per descrizione.
sub_rows = mart_rows(
    "pnrr_pagamenti__mart_submisura",
    select={
        "descrizione_submisura": "descrizione_submisura",
        "fin": "tot_finanziamento",
        "pag": "tot_pagamenti",
    },
)
per_desc: dict[str, tuple[float, float]] = {}
for row in sorted(
    sub_rows,
    key=lambda r: (
        str(r.get("descrizione_submisura") or ""),
        r.get("fin") or 0,
        r.get("pag") or 0,
    ),
):
    desc = row.get("descrizione_submisura")
    if not desc:
        continue
    fin, pag = per_desc.get(desc, (0.0, 0.0))
    per_desc[desc] = (fin + (row.get("fin") or 0), pag + (row.get("pag") or 0))

per_submisura = []
for desc, (fin_eur, pag_eur) in per_desc.items():
    fin_mln = round(fin_eur / 1e6, 1)
    pag_mln = round(pag_eur / 1e6, 1)
    per_submisura.append(
        {
            "submisura": desc,
            "fin_mln": fin_mln,
            "pag_mln": pag_mln,
            "pct": round(pag_mln / fin_mln * 100, 1) if fin_mln > 0 else 0,
        }
    )
per_submisura.sort(key=lambda r: (-r["fin_mln"], r["submisura"]))
per_submisura = per_submisura[:10]

# Composizione pagamenti per fonte (tutte le 14 voci del mart).
fonti_rows = mart_rows(
    "pnrr_pagamenti__mart_composizione_fonte",
    select={"fonte": "fonte", "importo_eur": "importo_eur"},
)
fonti = [
    {"fonte": row["fonte"], "mld": round((row.get("importo_eur") or 0) / 1e9, 2)}
    for row in sorted(
        fonti_rows,
        key=lambda r: (-(r.get("importo_eur") or 0), str(r.get("fonte") or "")),
    )
    if row.get("fonte")
]

write({"kpi": kpi, "per_submisura": per_submisura, "fonti": fonti})
