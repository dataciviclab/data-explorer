#!/usr/bin/env python3
"""Cross-view: Chi cattura la crescita — macro.

Legge NAMA10 (quota lavoro/capitale, salari, deflatore), produttività per
persona (Eurostat) e dipendenti (Eurostat) e produce la serie 1995-2024.
"""

import json
import pathlib
import sys

sys.path.insert(0, "src/data")
from _util import _parquet_refs, get_location
from lab_connectors.duckdb import safe_connect

nama_loc = get_location("eurostat_nama10_gdp")
prod_loc = get_location("eurostat_labour_productivity_nuts3")
emp_loc = get_location("eurostat_emp_nuts3")

# I tre dataset sono file unici: si leggono dal registry, l'anno nel path
# non è una finestra.
nama_refs = _parquet_refs("eurostat_nama10_gdp", [], nama_loc)
prod_refs = _parquet_refs("eurostat_labour_productivity_nuts3", [], prod_loc)
emp_refs = _parquet_refs("eurostat_emp_nuts3", [], emp_loc)

if not nama_refs or not prod_refs or not emp_refs:
    json.dump([], sys.stdout)
    sys.exit(0)

sql_path = (
    pathlib.Path(__file__).resolve().parents[2]
    / "cross-views"
    / "defs"
    / "chi-cattura-la-crescita-macro.sql"
)
sql_template = sql_path.read_text()


def cte(refs: list[str]) -> str:
    return " UNION ALL ".join(f"SELECT * FROM read_parquet('{r}')" for r in refs)


sql = (
    sql_template.replace("{cte_nama}", cte(nama_refs))
    .replace("{cte_prod}", cte(prod_refs))
    .replace("{cte_emp}", cte(emp_refs))
)

with safe_connect() as con:
    rows = con.sql(sql).fetchall()
    columns = [d[0] for d in con.sql(sql).description]

json.dump([dict(zip(columns, row)) for row in rows], sys.stdout, ensure_ascii=False)
