#!/usr/bin/env python3
"""Data loader: MEF Partecipazioni — per anno, categoria e settore.

Una riga del clean è una partecipazione: un'amministrazione e una società.
- partecipazioni e oneri si sommano su tutte le righe;
- gli addetti sono della società, ripetuti per ogni amministrazione che ne ha
  una quota: ogni società conta una volta sola nel gruppo;
- la quota media è la media semplice sulle partecipazioni con quota diretta.

Una società partecipata da più categorie compare in ognuna: addetti e società
distinte dell'anno non si ottengono sommando le righe e stanno in `totali`.
"""
import json, sys
sys.path.insert(0, "src/data")
from _util import get_location, _parquet_refs
from _views import dataset_years
from lab_connectors.duckdb import safe_connect

slug = "mef_partecipazioni"
years = dataset_years(slug, since=2020, until="last_complete")

location = get_location(slug)
if not years:
    raise RuntimeError("mef-partecipazioni: nessun anno disponibile")

parquet_refs = " UNION ALL ".join(
    f"SELECT * FROM read_parquet('{url}')" for url in _parquet_refs(slug, years, location))

# Addetti non plausibili dichiarati alla fonte, esclusi dal solo totale degli
# addetti e dichiarati nei Limiti della pagina: (anno, codice fiscale) → addetti.
# Il valore serve al controllo: se la fonte lo corregge, l'esclusione va tolta.
ADDETTI_ESCLUSI = {
    (2020, "90021020640"): 39129,   # Fondazione ITS Antonio Bruno: 1 nel 2022 e 2023
    (2021, "90021020640"): 39129,
    (2020, "00934000621"): 7697,    # GE.SE.SA.: poi tra 84 e 87
    (2023, "05848061007"): 162633,  # ACEA ATO 2: 1.552 nel 2020
}
ESCLUSI_SQL = ", ".join(f"({anno}, '{cf}')" for anno, cf in ADDETTI_ESCLUSI)
# La fonte scrive il codice fiscale tra parentesi quadre: il confronto non ne dipende.
CF_SQL = "TRIM(COALESCE(partecipata_codice_fiscale, ''), '[] ')"


def controlla_esclusi(con) -> None:
    """Un'esclusione che non trova più il suo valore è un errore, non un silenzio."""
    trovati = {(anno, cf): addetti for anno, cf, addetti in con.sql(f"""
        SELECT anno, {CF_SQL} AS cf, MAX(partecipata_numero_di_addetti)
        FROM ({parquet_refs})
        WHERE (anno, {CF_SQL}) IN ({ESCLUSI_SQL})
        GROUP BY ALL
    """).fetchall()}
    for (anno, cf), atteso in ADDETTI_ESCLUSI.items():
        if anno in years and trovati.get((anno, cf)) != atteso:
            raise RuntimeError(
                f"mef-partecipazioni: esclusione da rivedere, {cf} nel {anno}: "
                f"attesi {atteso} addetti, trovati {trovati.get((anno, cf))}")


METRICHE = ["num_partecipate", "societa_distinte", "totale_oneri", "totale_addetti", "quota_media", "num_quote"]


def aggrega(con, chiavi: list[str]) -> list[dict]:
    """Metriche per `chiavi`, con gli addetti contati una volta per società."""
    k = ", ".join(chiavi)
    rows = con.sql(f"""
        WITH base AS (
            SELECT anno,
                   amministrazione_categoria AS categoria,
                   partecipata_settore_attivita AS settore,
                   COALESCE(partecipata_codice_fiscale, partecipata_denominazione) AS societa,
                   quota_partecipazione_diretta AS quota,
                   totale_oneri_importo_impegnato AS oneri,
                   CASE WHEN (anno, {CF_SQL}) IN ({ESCLUSI_SQL}) THEN 0
                        ELSE GREATEST(COALESCE(partecipata_numero_di_addetti, 0), 0) END AS addetti
            FROM ({parquet_refs})
            WHERE amministrazione_categoria IS NOT NULL
              AND partecipata_settore_attivita IS NOT NULL
        ), per_societa AS (
            SELECT {k}, societa, COUNT(*) AS n, SUM(oneri) AS oneri, MAX(addetti) AS addetti
            FROM base GROUP BY {k}, societa
        ), quote AS (
            -- ORDER BY: la somma DOUBLE non dipende dall'ordine di lettura.
            SELECT {k}, AVG(quota ORDER BY quota) AS quota_media, COUNT(quota) AS num_quote
            FROM base GROUP BY {k}
        ), somme AS (
            SELECT {k}, SUM(n) AS num_partecipate, COUNT(*) AS societa_distinte,
                   SUM(oneri) AS totale_oneri, SUM(addetti) AS totale_addetti
            FROM per_societa GROUP BY {k}
        )
        SELECT {k}, {", ".join(METRICHE)}
        FROM somme JOIN quote USING ({k})
        ORDER BY {k}
    """).fetchall()
    return [
        {c: v if c in chiavi or c == "quota_media" else int(v or 0)
         for c, v in zip(chiavi + METRICHE, r)}
        for r in rows
    ]


with safe_connect() as con:
    controlla_esclusi(con)
    righe = aggrega(con, ["anno", "categoria", "settore"])
    totali = aggrega(con, ["anno"])

if not righe:
    raise RuntimeError("mef-partecipazioni: nessuna partecipazione nel parquet")

json.dump({"righe": righe, "totali": totali}, sys.stdout, ensure_ascii=False)
