#!/usr/bin/env python3
"""Cross-view: Chi cattura la crescita — settori (v2).

Legge il mart settoriale SBS (`istat_sbs_imprese__mart_sbs_settore`) e il
deflatore GVA Eurostat per NACE, e produce la matrice con valori reali per
ora e quote settoriali.

Nessun path GCS e nessun anno scritto nel loader: i mart vengono dal registry
e gli anni da `available_years`.
"""

import json
import pathlib
import sys

sys.path.insert(0, "src/data")
from _util import get_location, single_file_ref
from _views import mart_urls
from lab_connectors.duckdb import safe_connect

sbs_urls = mart_urls("istat_sbs_imprese__mart_sbs_settore")

# eurostat_gva_nuts3 è single-file: l'anno nel path non è una finestra.
gva_loc = get_location("eurostat_gva_nuts3")
gva_ref = single_file_ref("eurostat_gva_nuts3", gva_loc)
if not gva_ref:
    raise RuntimeError(
        "chi-cattura-la-crescita-settori: nessun parquet GVA pubblicato per eurostat_gva_nuts3"
    )

sql_path = (
    pathlib.Path(__file__).resolve().parents[2]
    / "cross-views"
    / "defs"
    / "chi-cattura-la-crescita-settori.sql"
)
sql_template = sql_path.read_text()

cte_sbs = " UNION ALL ".join(
    f"SELECT * FROM read_parquet('{url}')" for url in sbs_urls
)
cte_gva = f"SELECT * FROM read_parquet('{gva_ref}')"

sql = sql_template.replace("{cte_sbs}", cte_sbs).replace("{cte_gva}", cte_gva)

with safe_connect() as con:
    rows = con.sql(sql).fetchall()
    columns = [description[0] for description in con.sql(sql).description]

json.dump([dict(zip(columns, row)) for row in rows], sys.stdout, ensure_ascii=False)
