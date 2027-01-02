#!/usr/bin/env python3
"""Data loader: Elezioni Comunali — risultati dal 2016.

Legge i mart della pipeline. Nel clean elettori e votanti sono ripetuti su ogni
lista e candidato: sommarli pesava ogni comune per il numero delle sue liste e
distorceva l'affluenza. I mart contano ogni comune una volta per elezione.

Un anno senza turno nella fonte (date suppletive) è trattato dai mart come
primo turno.
"""
import sys

sys.path.insert(0, "src/data")
from _views import mart_rows, write

ANNO_MIN = 2016
TOP_CANDIDATI = 20


def _affluenza(row: dict) -> float:
    return round(row["votanti"] / row["elettori"] * 100, 1) if row["elettori"] else 0


def _primo_turno(rows: list[dict]) -> list[dict]:
    return [r for r in rows if r["turno"] == 1 and r["anno"] >= ANNO_MIN]


# 1. Affluenza per anno
trend = [
    {"anno": r["anno"], "elettori": int(r["elettori"]), "votanti": int(r["votanti"]),
     "affluenza": _affluenza(r)}
    for r in sorted(_primo_turno(mart_rows("elezioni_comunali__mart_serie_italia")), key=lambda r: r["anno"])
]

# 2. Affluenza per regione (ultimo anno)
regioni = _primo_turno(mart_rows("elezioni_comunali__mart_serie_regione"))
ultimo = max((r["anno"] for r in regioni), default=None)
per_regione = [
    {"regione": r["regione"], "elettori": int(r["elettori"]), "votanti": int(r["votanti"]),
     "comuni": int(r["comuni"]), "affluenza": _affluenza(r)}
    for r in sorted((r for r in regioni if r["anno"] == ultimo),
                    key=lambda r: (-r["elettori"], r["regione"]))
]

# 3. Candidati più votati al primo turno: il risultato migliore di ogni
#    candidato nel suo comune (chi si ricandida compare una volta sola).
candidati = [r for r in mart_rows("elezioni_comunali__mart_ranking_candidato") if r["anno"] >= ANNO_MIN]
candidati.sort(key=lambda r: (-r["voti_candidato"], r["comune"], r["regione"] or "",
                              r["candidato"], str(r["data_elezione"])))
top_sindaci, visti = [], set()
for r in candidati:
    chiave = (r["comune"], r["regione"], r["candidato"])
    if chiave in visti:
        continue
    visti.add(chiave)
    top_sindaci.append({"comune": r["comune"], "regione": r["regione"], "candidato": r["candidato"],
                        "lista": r["lista"], "voti": int(r["voti_candidato"]), "elettori": int(r["elettori"])})
    if len(top_sindaci) == TOP_CANDIDATI:
        break

if not (trend and per_regione and top_sindaci):
    raise RuntimeError("elezioni-comunali: primo turno assente in almeno un mart")

first, last = trend[0], trend[-1]

write({
    "kpi": {
        # Comuni omonimi di regioni diverse sono comuni distinti.
        "tot_comuni": len({(r["regione"], r["comune"]) for r in candidati}),
        "first_year": first["anno"],
        "last_year": last["anno"],
        "affluenza_first": first["affluenza"],
        "affluenza_last": last["affluenza"],
    },
    "trend": trend,
    "per_regione": per_regione,
    "top_sindaci": top_sindaci,
})
