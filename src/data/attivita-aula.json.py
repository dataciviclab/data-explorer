#!/usr/bin/env python3
"""Data loader: Attività in Aula — interventi e relatori della Camera.

Legge camera_interventi + camera_relatori e produce JSON con:
- trend: interventi e relazioni per anno (XIX legislatura, dal 2022)
- top_parlanti: deputati più attivi in aula
- top_relatori: deputati che relazionano di più
"""
import sys; sys.path.insert(0, "src/data")
from _util import get_location, _parquet_refs, single_file_ref
from _views import dataset_years, last_complete_year, latest_partition
from lab_connectors.duckdb import safe_connect
import json

LEGISLATURA_MIN = 2022
anni = dataset_years("camera_interventi", since=LEGISLATURA_MIN)
# I KPI usano solo anni completi: l'anno in corso non è confrontabile.
anno_completo = last_complete_year()
anno_top = anno_completo - 1 if anni else LEGISLATURA_MIN

def _refs_for(slug, years=None):
    """Ref HTTPS del dataset.

    ``years=None`` legge tutti i file: ``camera_relatori`` è partizionato per
    legislatura (16-19), non per anno, quindi il filtro temporale sta nella SQL.
    """
    loc = get_location(slug)
    return _parquet_refs(slug, years or [], loc)

def _source(refs):
    """Sorgente DuckDB unica per più parquet, con schema allineato per nome."""
    quoted = ", ".join("'" + ref.replace("'", "''") + "'" for ref in refs)
    return f"read_parquet([{quoted}], union_by_name = true)"


# camera_relatori è partizionato per legislatura (16-19): leggere solo
# l'ultima evita di contare due volte il 2022 a cavallo di XVIII/XIX.
rel_refs = _refs_for("camera_relatori", [latest_partition("camera_relatori")])
inter_refs = _refs_for("camera_interventi", anni)
dep_loc = get_location("camera_deputati_legislature")
dep_url = single_file_ref("camera_deputati_legislature", dep_loc)

with safe_connect() as con:
    con.sql("SET preserve_insertion_order = false")
    con.sql("SET threads = 2")

    leg_row = (
        con.sql(
            f"SELECT legislatura FROM read_parquet('{dep_url}') "
            "WHERE legislatura IS NOT NULL ORDER BY 1 DESC LIMIT 1"
        ).fetchone()
        if dep_url
        else None
    )
    legislatura = leg_row[0] if leg_row else "repubblica_19"

    # --- Interventi ---
    if inter_refs:
        inter_source = _source(inter_refs)
        trend_inter = con.sql(f"""
            SELECT EXTRACT(YEAR FROM data) AS anno,
                   COUNT(*) AS n_interventi,
                   COUNT(DISTINCT deputato_id) AS n_parlanti
            FROM {inter_source}
            WHERE data IS NOT NULL AND EXTRACT(YEAR FROM data) >= {LEGISLATURA_MIN}
            GROUP BY 1 ORDER BY 1
        """).fetchall()
    else:
        trend_inter = []

    # --- Relatori ---
    if rel_refs:
        rel_source = _source(rel_refs)
        trend_rel = con.sql(f"""
            SELECT EXTRACT(YEAR FROM data) AS anno,
                   COUNT(*) AS n_relat,
                   COUNT(DISTINCT deputato_id) AS n_relatori
            FROM {rel_source}
            WHERE data IS NOT NULL AND EXTRACT(YEAR FROM data) >= {LEGISLATURA_MIN}
            GROUP BY 1 ORDER BY 1
        """).fetchall()
    else:
        trend_rel = []

    # Merge trend
    trend_map = {}
    for r in trend_inter:
        a = int(r[0])
        trend_map[a] = {"anno": a, "n_interventi": int(r[1]), "n_parlanti": int(r[2]), "n_relat": 0, "n_relatori": 0}
    for r in trend_rel:
        a = int(r[0])
        if a in trend_map:
            trend_map[a]["n_relat"] = int(r[1])
            trend_map[a]["n_relatori"] = int(r[2])
        else:
            trend_map[a] = {"anno": a, "n_interventi": 0, "n_parlanti": 0, "n_relat": int(r[1]), "n_relatori": int(r[2])}
    trend = sorted(trend_map.values(), key=lambda x: x["anno"])

    # --- Top parlanti (ultimi due anni) ---
    # Determinismo (U-02, come #327): a parità di conteggio decide
    # deputato_id (poi cognome e nome, se l'anagrafica ha due righe); senza, chi entrava nei primi 15 e in che ordine dipendeva
    # dalla scansione parallela (stesso spareggio per i relatori).
    if inter_refs and dep_url:
        top_parl = con.sql(f"""
            SELECT i.deputato_id, COUNT(*) AS n_interventi,
                   d.nome, d.cognome
            FROM {inter_source} i
            LEFT JOIN read_parquet('{dep_url}') d
              ON i.deputato_id = d.persona_id AND d.legislatura = '{legislatura}'
            WHERE EXTRACT(YEAR FROM i.data) >= {anno_top}
              AND EXTRACT(YEAR FROM i.data) <= {anno_completo}
            GROUP BY 1, 3, 4
            ORDER BY 2 DESC, 1, 4, 3
            LIMIT 15
        """).fetchall()
    else:
        top_parl = []

    top_parlanti = [
        {"id": int(r[0]), "n_interventi": int(r[1]), "nome": r[2] or "", "cognome": r[3] or ""}
        for r in top_parl
    ]

    # --- Top relatori (ultimi due anni) ---
    if rel_refs and dep_url:
        top_rel = con.sql(f"""
            SELECT r.deputato_id, COUNT(*) AS n_relat,
                   d.nome, d.cognome
            FROM {rel_source} r
            LEFT JOIN read_parquet('{dep_url}') d
              ON r.deputato_id = d.persona_id AND d.legislatura = '{legislatura}'
            WHERE EXTRACT(YEAR FROM r.data) >= {anno_top}
              AND EXTRACT(YEAR FROM r.data) <= {anno_completo}
            GROUP BY 1, 3, 4
            ORDER BY 2 DESC, 1, 4, 3
            LIMIT 15
        """).fetchall()
    else:
        top_rel = []

    top_relatori = [
        {"id": int(r[0]), "n_relat": int(r[1]), "nome": r[2] or "", "cognome": r[3] or ""}
        for r in top_rel
    ]

    anni_kpi = [t["anno"] for t in trend if t["anno"] <= anno_completo][-2:]
    tot_inter = sum(t["n_interventi"] for t in trend if t["anno"] in anni_kpi)
    tot_rel = sum(t["n_relat"] for t in trend if t["anno"] in anni_kpi)
    ultimo = next(
        (t for t in reversed(trend) if t["anno"] <= anno_completo),
        trend[-1] if trend else {"anno": None, "n_parlanti": 0},
    )
    parlanti_ultimo = ultimo["n_parlanti"]

json.dump({
    "kpi": {
        "tot_interventi": tot_inter,
        "tot_relazioni": tot_rel,
        "parlanti_2025": parlanti_ultimo,  # alias deprecato: usare parlanti_ultimo
        "parlanti_ultimo": parlanti_ultimo,
        "anno_parlanti": ultimo["anno"],
        "anni_kpi": anni_kpi,
        "anno_completo": anno_completo,
        "ultimo_anno_dati": max(anni) if anni else None,
    },
    "trend": trend,
    "top_parlanti": top_parlanti,
    "top_relatori": top_relatori,
}, sys.stdout, ensure_ascii=False)
