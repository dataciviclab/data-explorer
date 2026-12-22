---
title: 'AI agents in the Lab'
head: '<meta name="description" content="How AI agents (Claude, OpenCode, …) take part in DataCivicLab through MCP: navigation, public data, and discussions.">'
toc: true
---

# AI agents in the Lab

DataCivicLab is designed to be queryable by AI agents too
(Claude, OpenCode, Cursor, …) through [MCP](https://modelcontextprotocol.io)
(Model Context Protocol). This applies both to contributors and to readers:
the infrastructure we use internally is public.

## The server for taking part: `dataciviclab`

The Lab's single server ([dcl-mcp](https://github.com/dataciviclab/dcl-mcp))
exposes 12 tools in three families:

| Family | Tools | What it allows |
|---|---|---|
| **Context** | `session_bootstrap`, `lab_map`, `find`, `explore`, `join_suggestions(slug)`, `workspace_triage` | Orientation, dataset, analysis, and mart search, sheets with schema, path, and metadata, joinable datasets, Lab status |
| **Discussions** | `github_list_discussions(query=…)`, `github_get_discussion(include_comments=True)`, `github_create_discussion`, categories | Reading and taking part in Discussions on GitHub |
| **Public data** | `gcs_query(slug, sql, layer=)` | Read-only SELECT (CTEs included) on the clean/mart Parquet files in the public buckets |

With this server alone an agent can find a relevant dataset or mart
(`find`, also with `type="mart"` → `explore`), check it with an SQL query
(`gcs_query`) and open or reply to a discussion (`github_*`), without
cloning anything.

## Installation

```bash
pip install "lab-connectors[mcp,duckdb] @ git+https://github.com/dataciviclab/lab-connectors.git"
pip install "dcl-mcp @ git+https://github.com/dataciviclab/dcl-mcp.git"
```

Configuration (generic MCP example):

```json
{
  "mcpServers": {
    "dataciviclab": {
      "command": "dcl-mcp"
    }
  }
}
```

Discussions need a `GITHUB_TOKEN` (GraphQL is authenticated even for
reading). Everything else works without a token.

## The Lab's other servers

For people working on the repositories (not only in chat):

| Server | Repository | Role |
|---|---|---|
| `legal-graph` | [legal-graph](https://github.com/dataciviclab/legal-graph) | Queryable graph of Italian law |

The **local pipeline** does not go through an MCP server: you use the CLI.

| Task | Command |
|---|---|
| SQL/schema/preview on raw/clean/mart | `toolkit inspect config` |
| run history and contracts | `toolkit inspect runs`, `toolkit contract` |
| probe/CKAN/links from a URL | `toolkit scout <url>` |
| Source Observatory artefacts | `so-source search\|check\|report\|dashboard` |

The `toolkit` and `source-observatory` MCP servers, deprecated since 5 December 2026,
were **removed** on 19 December 2026: the same tasks are done with the commands
in the table.

Routing: **published/org-wide/participation → `dataciviclab`**;
**local pipeline and sources → CLI**.

## Rules (they apply to agents too)

Agents work under the same rules as people:

- Figures must be **checked with a query** before they are published:
  a sheet or a description is not enough.
- PRs use the repository template; never merge without human review.
- Discussions are where questions and proposals go: read before
  you write, and check whether the question has already been asked.

The multi-repo workspace and the full setup are in
[Local setup](/en/methodology/documentation/local-setup). For the server's technical details:
[dcl-mcp](https://github.com/dataciviclab/dcl-mcp).

---

<p class="dcl-attribution"><small>Source: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/docs/agenti-ai.md" hreflang="it">dataciviclab/dataciviclab/docs/agenti-ai.md <span class="dcl-pending-label" aria-hidden="true">· IT</span><span class="dcl-sr-only"> (in Italian)</span></a> (Italian original, commit b8d9623). Licence: <a href="https://github.com/dataciviclab/dataciviclab/blob/main/LICENSE">MIT, LICENSE file in the source repository (© 2026 DataCivicLab)</a>. English translation of the original, reviewed by the Lab and kept in step with it; links are adapted to the new platform. If the two versions differ, the Italian original prevails.</small></p>
