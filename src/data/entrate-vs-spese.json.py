#!/usr/bin/env python3
"""Cross-view: Entrate vs Spese — Il Bilancio dello Stato.

Legge la definizione SQL da cross-views/defs/ e la esegue con DuckDB
su parquet GCS di bdap_entrate_stato + bdap_spese_stato.

Nota: entrambi i dataset hanno un UNICO file multi-anno (2025 contiene 2008-2025).
"""
import json
import pathlib
import sys

sys.path.insert(0, "src/data")
from _util import get_location, single_file_ref
from _views import latest_year
from lab_connectors.duckdb import safe_connect

ENTRATE_YEARS = [latest_year("bdap_entrate_stato")]
SPESE_YEARS = [latest_year("bdap_spese_stato")]

# Carica definizione SQL
sql_path = pathlib.Path(__file__).resolve().parents[2] / "cross-views" / "defs" / "entrate-vs-spese.sql"
sql_template = sql_path.read_text()

# Costruisci CTE con UNION ALL (un file per dataset)
entrate = single_file_ref("bdap_entrate_stato", get_location("bdap_entrate_stato"))
spese = single_file_ref("bdap_spese_stato", get_location("bdap_spese_stato"))
if not entrate or not spese:
    json.dump([], sys.stdout)
    sys.exit(0)
entrate_refs = [entrate]
spese_refs = [spese]

cte_entrate = " UNION ALL ".join(f"SELECT * FROM read_parquet('{r}')" for r in entrate_refs)
cte_spese = " UNION ALL ".join(f"SELECT * FROM read_parquet('{r}')" for r in spese_refs)

sql = sql_template.replace("{cte_entrate}", cte_entrate).replace("{cte_spese}", cte_spese)

with safe_connect() as con:
    rows = con.sql(sql).fetchall()
    columns = [d[0] for d in con.sql(sql).description]

data = [dict(zip(columns, row)) for row in rows]
json.dump(data, sys.stdout, ensure_ascii=False)
