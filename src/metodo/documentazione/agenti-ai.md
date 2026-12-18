---
title: 'Agenti AI nel Lab'
head: '<meta name="description" content="Come gli agenti AI (Claude, OpenCode, …) partecipano a DataCivicLab tramite MCP — navigazione, dati pubblici, discussioni.">'
toc: true
---

# Agenti AI nel Lab

DataCivicLab è progettato per essere interrogabile anche dagli agenti AI
(Claude, OpenCode, Cursor, …) tramite [MCP](https://modelcontextprotocol.io)
(Model Context Protocol). Questo vale per chi contribuisce e per chi legge:
la stessa infrastruttura che usiamo internamente è pubblica.

## Il server per partecipare: `dataciviclab`

Il server unico del Lab ([dcl-mcp](https://github.com/dataciviclab/dcl-mcp))
espone 12 tool in tre famiglie:

| Famiglia | Tool | Cosa permette |
|---|---|---|
| **Contesto** | `session_bootstrap`, `lab_map`, `find`, `explore`, `join_suggestions(slug)`, `workspace_triage` | Orientamento, ricerca dataset/analisi/mart, card con schema, path e metadati, dataset joinabili, stato del Lab |
| **Discussioni** | `github_list_discussions(query=…)`, `github_get_discussion(include_comments=True)`, `github_create_discussion`, categorie | Leggere e partecipare alle Discussion su GitHub |
| **Dati pubblici** | `gcs_query(slug, sql, layer=)` | SELECT read-only (anche CTE) sui parquet clean/mart dei bucket pubblici |

Con questo solo server un agente può: trovare un dataset o un mart rilevante
(`find`, anche con `type="mart"` → `explore`), verificarlo con una query SQL
(`gcs_query`) e aprire o rispondere a una discussione (`github_*`) — senza
clonare nulla.

## Installazione

```bash
pip install "lab-connectors[mcp,duckdb] @ git+https://github.com/dataciviclab/lab-connectors.git"
pip install "dcl-mcp @ git+https://github.com/dataciviclab/dcl-mcp.git"
```

Configurazione (esempio generico MCP):

```json
{
  "mcpServers": {
    "dataciviclab": {
      "command": "dcl-mcp"
    }
  }
}
```

Per le discussions serve un `GITHUB_TOKEN` (GraphQL autenticato anche in
lettura). Il resto funziona senza token.

## Gli altri server del Lab

Per chi lavora sui repo (non solo in chat):

| Server | Repo | Ruolo |
|---|---|---|
| `toolkit` | [toolkit](https://github.com/dataciviclab/toolkit) | Pipeline locale: contratti, SQL su raw/clean/mart del workspace, run |
| `source-observatory` | [source-observatory](https://github.com/dataciviclab/source-observatory) | Scouting fonti, probe URL, inventory |
| `legal-graph` | [legal-graph](https://github.com/dataciviclab/legal-graph) | Grafo del diritto italiano interrogabile |

Routing: **pubblicato/org-wide/partecipazione → `dataciviclab`**;
**workspace locale/pipeline → `toolkit`**; **fonti → `source-observatory`**.

## Regole (valgono anche per gli agenti)

Gli agenti operano con le stesse regole delle persone:

- I numeri vanno **verificati con una query** prima di essere pubblicati —
  una card o una description non bastano.
- Le PR usano il template del repo; mai mergiare senza review umana.
- Le Discussion sono il luogo delle domande e delle proposte: leggi prima
  di scrivere, cerca se la domanda è già stata fatta.

Il workspace multi-repo e il setup completo sono in
[Setup locale](/metodo/documentazione/local-setup). Per i dettagli tecnici del server:
[dcl-mcp](https://github.com/dataciviclab/dcl-mcp).

---

<p class="dcl-attribution"><small>Fonte: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/agenti-ai.md">dataciviclab/dataciviclab/docs/agenti-ai.md</a>. Licenza: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, file LICENSE del repository di origine (© 2026 DataCivicLab)</a>. Il contenuto è mostrato come nel repository di origine, con i link adattati alla nuova piattaforma.</small></p>
