#!/usr/bin/env python3
"""Data loader: BDAP LEA — spesa per regione e macro-area.

Legge il consolidato regionale (ente 999) e le sole voci di totale del Modello
LEA: 19999 prevenzione, 29999 distrettuale, 39999 ospedaliera, 48888 ricerca.
Le voci di dettaglio sono gerarchiche (un genitore contiene i figli): sommarle
conta più volte gli stessi euro e faceva finire il totale generale 49999 dentro
«Ricerca».

Resta sul clean perché nessun mart espone il consolidato regionale:
`mart_totale_ente` contiene solo i singoli enti, la cui somma conta due volte
gli scambi tra aziende sanitarie.
"""
import json
import sys

sys.path.insert(0, "src/data")
from _util import _parquet_refs, get_location
from _views import dataset_years
from lab_connectors.duckdb import safe_connect

MACRO_AREE = {
    "19999": "Prevenzione e sanità pubblica",
    "29999": "Assistenza distrettuale",
    "39999": "Assistenza ospedaliera",
    "48888": "Ricerca",
}

slug = "bdap_lea"
years = dataset_years(slug, since=2019, until="last_complete")
if not years:
    raise RuntimeError("bdap-lea-macro: nessun anno disponibile")

parquet_refs = " UNION ALL ".join(
    f"SELECT * FROM read_parquet('{url}')" for url in _parquet_refs(slug, years, get_location(slug)))
voci = ", ".join(f"'{voce}'" for voce in MACRO_AREE)

with safe_connect() as con:
    rows = con.sql(f"""
        SELECT anno_riferimento, descrizione_regione, codice_voce_contabile, importo_totale
        FROM ({parquet_refs})
        WHERE codice_ente_ssn = '999'
          AND codice_voce_contabile IN ({voci})
          AND importo_totale IS NOT NULL
        ORDER BY anno_riferimento, descrizione_regione, codice_voce_contabile
    """).fetchall()

if not rows:
    raise RuntimeError("bdap-lea-macro: nessuna riga di consolidato regionale (ente 999)")
if len({r[:3] for r in rows}) != len(rows):
    raise RuntimeError("bdap-lea-macro: più righe di consolidato per regione, anno e voce")

json.dump([
    {"anno": int(anno), "descrizione_regione": regione,
     "descrizione_voce_contabile": MACRO_AREE[voce], "importo_totale": importo}
    for anno, regione, voce, importo in rows
], sys.stdout, ensure_ascii=False)
