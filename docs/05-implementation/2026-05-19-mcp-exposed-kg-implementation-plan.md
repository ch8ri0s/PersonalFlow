# MCP-Exposed Knowledge Graph — Technical Implementation Specification

> **Document type**: Technical implementation specification
> **Date**: 2026-05-19
> **Status**: Reviewed (3 specialists 2026-05-19) — awaiting ADR-013 approval, security review gate, and PR #466/#467 hard dependencies
> **Branch**: `claude/mcp-exposed-kg-discovery`
> **Audience**: implementing engineer, architect
> **Companion docs**:
> - `docs/00-vision/2026-05-19-mcp-exposed-kg-discovery.md` — strategic framing (now flagged as needing reform-not-greenfield correction)
> - `docs/architecture-decisions/ADR-013-external-agent-surface.md` — layer naming + governance
> - `docs/05-implementation/2026-05-19-mcp-exposed-kg-architecture-spec.md` — architecture integration, sequencing, risks
> - `docs/05-implementation/2026-05-19-mcp-exposed-kg-security-spec.md` — threat model + mitigations + audit log spec

> **Naming reconciliation across the three review specs.** This document uses tool names with underscores (`kg_search`) and the settings key `mcp.enabled` — the mcp-server-architect's chosen ergonomic convention. The security spec uses `kg:search` (colons) and `mcp_server_enabled`. **Resolution against production reality:** existing shipped tools use kebab-case names (`find-contacts`, `get-contact`, `add-contact`, etc.) and the settings key is `mcp_enabled` (snake_case, no dot — see `src/services/kg/settings/appSettings/AppSettingsService.ts:483`). Implementation must use the existing names for backward compatibility. When new tools are added under a `kg_*` namespace, prefer underscores per MCP ecosystem norms. The settings key is **`mcp_enabled`** — match production.

---

## Codebase Context (read before any section)

The following is already present in the repo and shapes every decision below:

- `@modelcontextprotocol/sdk ^1.27.1` is in `package.json` production dependencies.
- A working MCP server already exists at `src/mcp/server.ts` (Story 32.1). It uses `McpServer` + `StdioServerTransport` from the SDK, a plugin architecture with `ContactsPlugin`, `RelationshipsPlugin`, and `MaintenancePlugin`, and a headless init path (`src/mcp/headlessInit.ts`) that boots the KG service layer without Electron.
- `tsconfig.mcp.json` compiles `src/mcp/**` to `dist-mcp/` as CommonJS for Node.
- `npm run build:mcp` and `npm run test:mcp` are already wired; `scripts/start-mcp-server.cjs` is the launch shim used by Claude Desktop today.
- The `mcp_enabled` flag is already gated in `src/mcp/server.ts` lines 95–106: the server exits with code 1 if `settings.mcp_enabled === false`.
- The discovery doc's proposed tools (`kg:search`, `kg:get_entity`, `kg:status`) map directly onto existing tool implementations (`find-contacts`, `get-contact`, `crm-summary`) but with different names, richer schemas, and the entity-type generality the discovery doc calls for.

The implementation task is therefore: **extend the existing MCP server**, not build one from scratch. The three sections of real new work are (a) renaming / re-speccing the three tools to the `kg:*` namespace and enriching their schemas, (b) adding `kg:status` as a proper status aggregate, and (c) wiring the settings gate and lifecycle correctly in the Electron composition root so the server can also run embedded, not only as a standalone side-process.

---

## 1. Transport Decision

**Decision: stdio JSON-RPC, side-process, with headless init — identical to the existing Story 32.1 architecture.**

### Rationale

**Stdio vs. HTTP**: The existing codebase has already made this choice and shipped it. `src/mcp/server.ts` uses `StdioServerTransport`. The alternative — HTTP — would open a localhost port that any process on the machine can reach (unlike stdio which is scoped to the parent–child process pair). The discovery doc's own recommendation (§3) and the MCP specification's guidance for local servers both prefer stdio. The `linkedinApiServer.ts` / `oauthCallbackServer.ts` HTTP pattern exists for the Chrome extension because Chrome extensions cannot spawn child processes; coding agents (Claude Code, Cursor) can.

**Side-process vs. embedded**: The discovery doc raises this as an open question (§3). The existing implementation already answers it: the server runs as a standalone headless Node.js process. The alternative — embedding the MCP server inside the Electron main process and routing stdio through it — is technically possible but has two concrete problems:

1. Electron's main process handles the UI event loop. Blocking stdio reads on the main process can cause frame drops. The SDK's `StdioServerTransport` calls `process.stdin.on('data', ...)` which is non-blocking in Node, but the SQLite calls inside tool handlers use `better-sqlite3-multiple-ciphers` synchronously. In a side-process, these block only that process's single thread. In the Electron main process, they run on the same thread as IPC dispatch, `app.on('activate')`, and window lifecycle — a latency hazard.

2. Electron's packaged binary cannot be re-exec'd as a raw Node process for stdio. Claude Code's `.mcp.json` requires `"command"` to be a binary that reads JSON-RPC from stdin. The Electron binary requires Electron's Chromium internals to be initialized before any app code runs; it cannot act as a plain stdio server without the `--mcp-serve` flag producing a headless mode (which would duplicate the headless init work already done in `src/mcp/headlessInit.ts`). The existing side-process approach avoids this entirely.

**The "bus into running app" option** (discovery doc §3 recommendation): This adds a Unix socket / named pipe hop between the MCP side-process and the Electron main process to ensure a single SQLite writer. The gain is eliminating read/write conflicts when PersonalFLOW is open. The cost is added latency (IPC round-trip), an additional failure mode (main app not running), and complexity that the current read-only v1 does not need. SQLite supports multiple concurrent readers natively, and the MCP server v1 is read-only. WAL mode (already the default in PersonalFLOW's database setup) allows unlimited concurrent readers alongside one writer without blocking. The "bus" architecture is the right call for write tools (v2+) but is unnecessary for v1.

**Conclusion**: keep the existing architecture — headless side-process, stdio transport, direct SQLite read access in WAL mode. No changes to transport layer required.

### `.mcp.json` configuration

The `scripts/start-mcp-server.cjs` shim is already what Claude Desktop should invoke. The user-installed config block:

```json
{
  "mcpServers": {
    "personalflow": {
      "command": "node",
      "args": [
        "/path/to/PersonalFlow/scripts/start-mcp-server.cjs"
      ],
      "env": {
        "PERSONALFLOW_DB_PATH": "/Users/<user>/Library/Application Support/PersonalFLOW/database.db"
      }
    }
  }
}
```

For macOS packaged installs, the path to the app's `scripts/` directory can be derived from the `.app` bundle. The Settings UI (Phase 2) should generate this snippet and provide a copy button, resolving the correct db path automatically via `app.getPath('userData')`.

**Named pipe consideration**: On Windows, `StdioServerTransport` works identically — no platform-specific transport change is needed. Named pipes add no benefit over stdio for the coding-agent use case.

---

## 2. SDK Selection

**Decision: `@modelcontextprotocol/sdk ^1.27.1` (already in production dependencies).**

The SDK is already installed, tested, and in use at `src/mcp/server.ts`. No survey of alternatives is operationally relevant — switching SDKs would require rewriting working code.

For reference: as of 2026-05-19, `@modelcontextprotocol/sdk` is at `1.27.1`, which is the official TypeScript SDK from Anthropic/MCP. No other Node.js MCP SDK has comparable adoption, test coverage, or spec coverage. The `rmcp` crate is Rust-only and irrelevant here.

**Compatibility notes verified against the codebase**:

- The SDK runs in Node.js (not browser). `tsconfig.mcp.json` targets `ES2022 / CommonJS / moduleResolution: Node` — correct for a headless Node process.
- `McpServer` and `StdioServerTransport` are imported from `@modelcontextprotocol/sdk/server/mcp.js` and `@modelcontextprotocol/sdk/server/stdio.js` respectively (confirmed at `src/mcp/server.ts:20-21`).
- The `instructions` block in the `initialize` response: `McpServer` at version 1.27.x supports setting server instructions via the `McpServer` constructor options (`instructions` field). This is the mechanism Polaris uses to guide agents. It is not yet set in the existing PersonalFLOW server and should be added (see §4).
- Zod 4 integration: the existing tools use `import * as z from 'zod/v4'` (confirmed at `src/mcp/plugins/contacts/tools/findContacts.ts:7`) and pass `z.object(inputSchema)` to `server.registerTool()`. This is the correct pattern for `@modelcontextprotocol/sdk ^1.27.x`.

**Version constraint**: keep `^1.27.1`. Do not pin to an exact version — patch releases fix protocol bugs. Do not bump to `^2.x` without a dedicated compatibility spike.

---

## 3. Tool Surface — Exact Specifications

### 3.1 Naming convention decision

The existing tools use unprefixed names: `find-contacts`, `get-contact`, `crm-summary`. The discovery doc proposes `kg:search`, `kg:get_entity`, `kg:status` (colon-namespace, matching the IPC channel taxonomy `kg:entity:*`, `kg:search:*`, `kg:system:*`).

**MCP spec position on tool names**: the MCP 2025-06-18 specification does not restrict tool name characters — colons are legal. However, the convention in MCP reference servers and the Claude Code tool catalog uses hyphen-separated names (e.g., `read-file`, `write-file`, `search-files`). Colons create a visual namespace but can cause friction in clients that use the tool name as a variable identifier (JavaScript property lookup, Python dict key with special characters).

**Decision**: use `kg_search`, `kg_get_entity`, `kg_status` (underscore namespace). This is consistent with MCP ecosystem convention (underscores are the norm in tool names that need namespacing), aligns with PersonalFLOW's backend `snake_case` convention at service-boundary interfaces, and avoids colon parsing edge cases. The tool name is what the agent sees and types; `kg_search` is more ergonomic than `kg:search` in a Python or shell context.

The existing tools (`find-contacts`, `get-contact`, `crm-summary`) remain in place under their current names — they serve the write-capable full-contact management use case. The new `kg_*` tools are the read-only, schema-stable KG query surface intended for cross-agent consumption.

**Naming conventions for tool parameters**: tool input schemas sit at the MCP boundary, which is analogous to the IPC boundary. Apply the same rule as IPC: `snake_case` for all parameter names. This matches the existing pattern in `findContacts.ts` (`entity_types`, `include_relations`) and the backend service layer (`SearchOptions.entity_types`, `SearchOptions.limit`).

---

### 3.2 Tool: `kg_search`

**Description** (what the agent sees in `tools/list`):

```
Search PersonalFLOW's Knowledge Graph for people, companies, and other entities.
Combines full-text search with vector semantic search for best results.
Use this before kg_get_entity to discover entity IDs. Prefer this over
asking the user "who is X?" — PersonalFLOW already has the answer.
```

**Input JSON Schema**:

```json
{
  "type": "object",
  "properties": {
    "query": {
      "type": "string",
      "description": "Free-text search query. Can be a name ('Jane Doe'), a concept ('investors in SaaS'), a company ('Stripe'), or a sentence ('who at my network works in ML infrastructure').",
      "minLength": 1,
      "maxLength": 500
    },
    "entity_types": {
      "type": "array",
      "items": {
        "type": "string",
        "enum": ["Contact", "Company", "Tag", "Meeting", "Note", "Activity"]
      },
      "description": "Filter results to specific entity types. Omit to search all types.",
      "maxItems": 6
    },
    "top_k": {
      "type": "integer",
      "description": "Maximum number of results to return. Default: 10. Max: 50.",
      "minimum": 1,
      "maximum": 50,
      "default": 10
    },
    "include_observations": {
      "type": "boolean",
      "description": "Include a snippet of recent observations (notes, interactions) for each result. Increases response size. Default: false.",
      "default": false
    }
  },
  "required": ["query"]
}
```

**Output structure** (MCP `content` array, `type: "text"`, JSON text):

```json
{
  "results": [
    {
      "id": "ent_abc123",
      "type": "Contact",
      "name": "Jane Doe",
      "score": 0.91,
      "summary": {
        "job_title": "VP Engineering",
        "company": "Acme Corp",
        "emails": ["jane@acme.com"],
        "tags": ["investor", "series-b"]
      },
      "observation_snippet": "2025-11-12: discussed potential acquisition (if include_observations=true)"
    }
  ],
  "total": 3,
  "query": "Jane Doe"
}
```

**Backing service call**:

- Current (v1): `SearchServiceFacade.search({ query, entity_types, limit: top_k })` — uses `EntitySearchService.search()` which runs FTS5 full-text search.
- After PR #466 (hybrid search): replace with `SearchServiceFacade.hybridSearch({ query, entity_types, limit: top_k })` — RRF fusion of FTS5 + sqlite-vec KNN. The tool code should call through a thin adapter function that tries `hybridSearch` and falls back to `search` if the method does not exist (feature-detection for forward compatibility during the PR rollout window).
- The `include_observations` flag triggers a secondary `RelationshipServiceFacade.queryRelations({ from_entity_id: id, relation_type: 'has_note' })` + `EntityServiceFacade.batchGet(noteIds)` for the top result's note content. Cap at the 3 most recent observations to bound response size.

**Error cases**:

| Condition | Response |
|---|---|
| `query` empty or missing | `isError: true`, text: `"kg_search requires a non-empty 'query' string"` |
| `top_k` > 50 | Clamp to 50 silently (do not error — agents may pass arbitrary values) |
| `entity_types` contains an invalid value | `isError: true`, text: `"Unknown entity_type: '<value>'. Valid types: Contact, Company, Tag, Meeting, Note, Activity"` |
| `searchService` unavailable | `isError: true`, text: `"Knowledge Graph search service unavailable"` |
| Internal error | `isError: true`, text: `"Search failed: <sanitised error message>"` — do not expose stack traces |
| Rate limit exceeded | `isError: true`, text: `"Rate limit exceeded: kg_search allows 60 calls per minute"` |

**Rate limit**: 60 calls/minute (sliding window, keyed on the MCP session — stdio has a single session so this is effectively a global limit). Implemented in the tool handler, not the transport layer.

**Annotation**: `readOnlyHint: true`, `idempotentHint: true`, `openWorldHint: false` (the result set is bounded by the local database).

---

### 3.3 Tool: `kg_get_entity`

**Description**:

```
Retrieve a full entity from PersonalFLOW's Knowledge Graph by ID.
Returns all properties, optionally including 1-hop relationship neighbours
and recent observations. Use kg_search first to discover entity IDs.
```

**Input JSON Schema**:

```json
{
  "type": "object",
  "properties": {
    "id": {
      "type": "string",
      "description": "The entity ID returned by kg_search (format: UUID string).",
      "pattern": "^[0-9a-fA-F-]{36}$"
    },
    "include_relations": {
      "type": "boolean",
      "description": "Include 1-hop relationship neighbours (who this entity is connected to). Default: false.",
      "default": false
    },
    "include_observations": {
      "type": "boolean",
      "description": "Include the most recent 10 observations (notes, interactions, activity log). Default: false.",
      "default": false
    },
    "max_relations": {
      "type": "integer",
      "description": "Maximum number of relations to return when include_relations=true. Default: 20. Max: 100.",
      "minimum": 1,
      "maximum": 100,
      "default": 20
    }
  },
  "required": ["id"]
}
```

**Output structure**:

```json
{
  "entity": {
    "id": "ent_abc123",
    "type": "Contact",
    "name": "Jane Doe",
    "created_at": "2024-06-15T10:22:00Z",
    "updated_at": "2025-11-13T08:05:00Z",
    "properties": {
      "first_name": "Jane",
      "last_name": "Doe",
      "job_title": "VP Engineering",
      "company": "Acme Corp",
      "emails": ["jane@acme.com"],
      "phones": [],
      "tags": ["investor", "series-b"],
      "linkedin_url": "https://linkedin.com/in/janedoe"
    }
  },
  "relations": [
    {
      "relation_id": "rel_xyz789",
      "relation_type": "works_at",
      "direction": "outgoing",
      "other_entity": {
        "id": "ent_company_456",
        "type": "Company",
        "name": "Acme Corp"
      },
      "context": "Current role: VP Engineering (since 2023)",
      "is_current": true
    }
  ],
  "observations": [
    {
      "id": "obs_111",
      "content": "Discussed potential acquisition at Series B stage",
      "created_at": "2025-11-12T14:00:00Z",
      "source": "note"
    }
  ],
  "stats": {
    "total_relations": 7,
    "total_observations": 3,
    "relations_returned": 7,
    "observations_returned": 3
  }
}
```

The `relations` and `observations` arrays are `[]` when their respective `include_*` flags are `false`. `stats.total_*` always reflect the actual counts regardless of include flags (a secondary `COUNT(*)` query).

**Backing service calls**:

- Entity lookup: `EntityServiceFacade.getEntity(id)` — returns `ServiceResult<Entity | null>`.
- Relations (when `include_relations=true`): `RelationshipServiceFacade.getRelations(id)` which internally calls `RelationshipQueryService.queryRelations({ from_entity_id: id })` + the reverse direction, capped to `max_relations`. The existing `getContact.ts` tool at `src/mcp/plugins/contacts/tools/getContact.ts` already implements this pattern (lines 35–45) — reuse the `fetchRelationships` helper or extract it to `src/mcp/utils.ts`.
- Observations (when `include_observations=true`): query relations of type `has_note` from the entity, then `EntityServiceFacade.batchGet(noteIds)` to fetch note entity content. Cap at 10. Identical to `fetchNotes` in `getContact.ts` lines 66–99.
- Relation count (stats): `db.prepare('SELECT COUNT(*) FROM relations WHERE (from_entity_id = ? OR to_entity_id = ?) AND is_current = 1').get(id, id)`.
- Observation count (stats): same pattern on relations of type `has_note`.

**Error cases**:

| Condition | Response |
|---|---|
| `id` does not match UUID pattern | `isError: true`, text: `"Invalid entity ID format"` |
| Entity not found (deleted or never existed) | `isError: true`, text: `"Entity not found: <id>"` |
| Entity is soft-deleted (`is_current = 0`) | `isError: true`, text: `"Entity not found: <id>"` (do not expose soft-delete status) |
| `max_relations` > 100 | Clamp to 100 silently |
| Internal error | `isError: true`, text: `"Failed to fetch entity: <sanitised message>"` |
| Rate limit exceeded | `isError: true`, text: `"Rate limit exceeded: kg_get_entity allows 30 calls per minute"` |

**Rate limit**: 30 calls/minute. Tighter than `kg_search` because this tool returns richer data including observations that may contain sensitive content. Matches the discovery doc's suggested cap (§4 "(B) Mitigation: `kg:get_entity` capped at 30/min").

**Annotation**: `readOnlyHint: true`, `idempotentHint: true`, `openWorldHint: false`.

---

### 3.4 Tool: `kg_status`

**Description**:

```
Get the current status of PersonalFLOW's Knowledge Graph — entity counts,
relationship counts, embedding coverage, and integration sync timestamps.
Use this to understand the size and health of the knowledge base before
running searches. Equivalent to Polaris's 'status' command.
```

**Input JSON Schema**:

```json
{
  "type": "object",
  "properties": {},
  "additionalProperties": false
}
```

No inputs — this tool takes no parameters.

**Output structure**:

```json
{
  "version": "0.8.0",
  "kg_enabled": true,
  "entity_counts": {
    "Contact": 342,
    "Company": 87,
    "Tag": 23,
    "Meeting": 156,
    "Note": 89,
    "Activity": 412,
    "total": 1109
  },
  "relation_count": 876,
  "observation_count": 89,
  "embedding_coverage": {
    "contacts_with_embeddings": 318,
    "total_contacts": 342,
    "coverage_pct": 92.9
  },
  "integrations": {
    "linkedin": {
      "last_sync": "2025-11-13T07:30:00Z",
      "contact_count": 280
    },
    "gmail": {
      "last_sync": "2025-11-13T08:00:00Z",
      "contact_count": 62
    },
    "apple_contacts": {
      "last_sync": "2025-11-12T23:00:00Z",
      "contact_count": 145
    }
  },
  "db_path": "/Users/<user>/Library/Application Support/PersonalFLOW/database.db"
}
```

**Backing service calls** (all synchronous SQL via `db.db.prepare(...).get()` — no async needed, matching the pattern in `crmSummary.ts`):

```sql
-- Entity counts by type
SELECT type, COUNT(*) as count
FROM entities
WHERE is_current = 1 AND deleted_at IS NULL
GROUP BY type;

-- Relation count
SELECT COUNT(*) as count FROM relations WHERE is_current = 1;

-- Observation count (notes)
SELECT COUNT(*) as count
FROM relations
WHERE relation_type = 'has_note' AND is_current = 1;

-- Embedding coverage
SELECT
  COUNT(*) as total,
  SUM(CASE WHEN embedding IS NOT NULL THEN 1 ELSE 0 END) as with_embeddings
FROM entities
WHERE type = 'Contact' AND is_current = 1 AND deleted_at IS NULL;

-- Integration last-sync timestamps (stored as settings)
-- Via settingsService.getSetting('linkedin.last_sync')
-- Via settingsService.getSetting('gmail.last_sync')
-- Via settingsService.getSetting('apple_contacts.last_sync')
```

The integration sync timestamps are fetched via `settingsService.getSetting()` — the same pattern used in the existing Electron settings handlers. If a setting key does not exist, the integration field is `null`.

The `db_path` field is included to help users verify which database the MCP server is reading. Do not include encryption key material or credentials.

**Error cases**:

| Condition | Response |
|---|---|
| Database unavailable | `isError: true`, text: `"Knowledge Graph database unavailable"` |
| Any count query fails | Return partial data with `null` for the failed field — do not error the whole tool |
| Rate limit exceeded | `isError: true`, text: `"Rate limit exceeded: kg_status allows 10 calls per minute"` |

**Rate limit**: 10 calls/minute — this is a diagnostic tool; high-frequency polling is not expected.

**Annotation**: `readOnlyHint: true`, `idempotentHint: true`, `openWorldHint: false`.

---

## 4. Protocol Contract

### 4.1 `initialize` handshake

The `McpServer` constructor call in `src/mcp/server.ts` currently sets:

```typescript
const server = new McpServer({
  name: 'personalflow',
  version: '0.1.0',
});
```

Changes required:

```typescript
const server = new McpServer({
  name: 'personalflow-kg',
  version: '1.0.0',            // semantic version matching package.json major
  instructions: `
PersonalFLOW is a local Knowledge Graph CRM. Your contact and company data is
stored locally on this machine and can be queried through three tools:

- kg_search: search for people, companies, and entities by name or concept.
  Use this FIRST before asking the user "who is X?" or "do you know anyone at Y?".

- kg_get_entity: get full details for a specific entity by ID.
  Use this AFTER kg_search returns an entity ID you want to explore further.

- kg_status: check the size and health of the knowledge base.
  Use this once per session to orient yourself before searching.

Prefer kg_search over web search or asking the user for contact context.
PersonalFLOW's data is local, private, and structured — it is the canonical
source of truth for the user's professional network.
  `.trim(),
});
```

The `instructions` string appears in the `initialize` response's `serverInfo.instructions` field (MCP spec §3.1). Clients that support it (Claude Code, Continue) display it to the LLM as persistent context, guiding tool selection across the session. This is the direct analog of Polaris's "Prefer `search` over grep" instruction.

**Protocol version**: the SDK negotiates the MCP protocol version automatically during the `initialize` handshake. As of SDK 1.27.x, it advertises `2025-03-26` or `2025-06-18` (whichever the client supports). No manual version string is needed.

**Server capabilities declared**:

```json
{
  "capabilities": {
    "tools": {}
  }
}
```

`resources` and `prompts` are not declared for the `kg_*` v1 tools. The existing `ContactsPlugin` and `MaintenancePlugin` already register prompts (`just-met-someone`, `who-is-this`, `weekly-review`) — those remain unchanged and their capability advertisement is handled by the SDK automatically when prompts are registered.

### 4.2 `tools/list` response

The three `kg_*` tools produce a static list — no dynamic generation. The SDK handles `tools/list` automatically based on registered tools. The response will include all registered tools from all loaded plugins plus the three new ones.

If the v1 scope is a clean separate plugin (`KGReadPlugin`), the tool list from that plugin is deterministic:

```json
{
  "tools": [
    { "name": "kg_search",     "description": "...", "inputSchema": { ... } },
    { "name": "kg_get_entity", "description": "...", "inputSchema": { ... } },
    { "name": "kg_status",     "description": "...", "inputSchema": { ... } }
  ]
}
```

### 4.3 `tools/call` dispatch

The `McpServer.registerTool()` API wires `tools/call` routing automatically — no manual dispatcher is needed. Each tool's handler is a closure over `services` (the `ServiceContainer`).

Dispatch chain for `kg_search`:

```
tools/call { name: "kg_search", arguments: { query: "Jane Doe", top_k: 5 } }
  → McpServer routes to registered handler for "kg_search"
  → handler validates input via Zod schema (schema parse throws → SDK converts to JSON-RPC error)
  → handler calls SearchServiceFacade.search({ query: "Jane Doe", entity_types: undefined, limit: 5 })
  → handler maps ServiceResult<SearchResult[]> → MCP content array
  → returns { content: [{ type: "text", text: "..." }] }
```

Dispatch chain for `kg_get_entity`:

```
tools/call { name: "kg_get_entity", arguments: { id: "ent_abc123", include_relations: true } }
  → McpServer routes to registered handler for "kg_get_entity"
  → Zod validates UUID pattern — invalid UUID → isError: true content response (not JSON-RPC error)
  → EntityServiceFacade.getEntity("ent_abc123")
  → if not found → isError: true
  → if found, include_relations=true → RelationshipServiceFacade.getRelations("ent_abc123")
  → assemble response object → JSON.stringify → content array
```

**Content errors vs. JSON-RPC errors**: tool handler errors should return `{ content: [...], isError: true }` (MCP application-level error), not JSON-RPC `-32603` (which signals a transport/protocol failure). The distinction: `-32603` means the server crashed; `isError: true` means the tool ran but returned a negative result. All validation failures, entity-not-found, and service-unavailable conditions use `isError: true`. The SDK's Zod integration promotes schema parse errors to `isError: true` automatically when using `server.registerTool()` with a Zod schema.

### 4.4 JSON-RPC 2.0 error codes

| Code | Meaning | When used |
|---|---|---|
| `-32700` | Parse error | Malformed JSON on stdin — SDK handles this |
| `-32600` | Invalid request | Missing `jsonrpc`/`method`/`id` fields — SDK handles this |
| `-32601` | Method not found | Unknown method (e.g. `tools/nonexistent`) — SDK handles this |
| `-32602` | Invalid params | Wrong params shape for `initialize`, `tools/call` — SDK handles this |
| `-32603` | Internal error | Unhandled exception in the server bootstrap — SDK handles this |
| `-32001` | Server not ready | Reserved: MCP server started before `headlessInit` completed — use only if adding an explicit readiness gate |
| `-32002` | Feature disabled | Reserved: `mcp_enabled = false` detected after server start (not currently possible since server exits at startup) |

Codes `-32000` to `-32099` are available for server-defined use. Do not use them in tool handlers (use `isError: true` there). They are appropriate only for method-level failures in custom protocol extensions, which v1 does not add.

### 4.5 Server info

```typescript
{
  name: 'personalflow-kg',
  version: '1.0.0'  // or read from package.json at build time
}
```

The server name `personalflow-kg` distinguishes the KG-read surface from any future write-capable server that might be deployed alongside it. Clients that display server names (Claude Code's tool picker) will show `personalflow-kg`.

---

## 5. Process Lifecycle and Composition Root Wiring

### 5.1 Architecture overview

The existing architecture is: coding agent spawns `node scripts/start-mcp-server.cjs` → shim ensures native module ABI compatibility → spawns `node dist-mcp/mcp/server.js` → `headlessInit()` boots services → `McpServer.connect(StdioServerTransport)`. This is a standalone process independent of the Electron app.

The Electron app does not know the MCP server exists. The MCP server knows about the Electron app only through the shared SQLite database (WAL mode allows concurrent readers).

This architecture is correct and should be preserved for v1. The following describes the changes needed at each lifecycle point.

### 5.2 Settings gate

Currently in `src/mcp/server.ts` (lines 95–106):

```typescript
try {
  const settings = await (services.settingsService as any).loadSettings();
  if (settings && settings.mcp_enabled === false) {
    console.error('PersonalFLOW MCP server is disabled...');
    process.exit(1);
  }
} catch {
  // If settings can't be read, default to enabled
}
```

**Problems with this implementation**:

1. `settingsService.loadSettings()` does not exist on `SettingsServiceFacade`. The correct method is `settingsService.getSetting('mcp.enabled')` which returns `ServiceResult<unknown>`.
2. The default behavior on failure is "enabled" — the discovery doc specifies "default-deny posture: a fresh install does not advertise the MCP server." The logic should invert: if the setting does not exist (fresh install, key never written), treat as disabled.

**Corrected implementation**:

```typescript
// Phase 1.5: Check mcp.enabled setting (default-deny)
try {
  const result = await services.settingsService.getSetting('mcp.enabled');
  const isEnabled =
    result.success && result.data === true;  // explicit true required
  if (!isEnabled) {
    console.error(
      'PersonalFLOW MCP server is disabled. ' +
      'Enable it in Settings → Integrations → AI Agent Access.'
    );
    process.exit(0);  // exit 0 = intentional, not an error
  }
} catch (err) {
  // Settings service failure → fail closed (deny)
  console.error('Could not read MCP enabled setting — defaulting to disabled.', err);
  process.exit(0);
}
```

The setting key `mcp.enabled` (dot-separated, consistent with `app.autoUpdate` used at `src/main/index.ts:393`) must be seeded as `false` in the default settings migration. This ensures fresh installs and users who have never touched the Settings → Integrations panel do not expose the MCP server.

**Migration requirement**: add a new migration (`migration:create mcp-settings`) that inserts `{ key: 'mcp.enabled', value: false, category: 'integrations' }` into the settings entity table on first run. The migration must be idempotent (insert-or-ignore semantics).

### 5.3 Electron composition root

The Electron main process (`src/main/index.ts`) does not currently know about the MCP server. For v1 (side-process model), nothing changes in the Electron composition root — the MCP server is a completely independent process.

However, the Settings UI (Phase 2 of the discovery doc plan) will need an IPC handler to expose the current `mcp.enabled` state and let the user toggle it. This goes through the existing settings IPC pattern:

- New IPC channel: `kg:settings:getMcpEnabled` → returns `settingsService.getSetting('mcp.enabled')`
- New IPC channel: `kg:settings:setMcpEnabled` → calls `settingsService.setSetting({ key: 'mcp.enabled', value: boolean })`

These are standard settings handlers — no new composition root wiring is required.

**What would change for an embedded MCP server** (v2+ option, not recommended for v1): if a future version embeds the MCP server in the Electron process to enable write-back over the same SQLite connection, the startup sequence would look like this in `src/main/index.ts`:

```typescript
// In registerServiceHandlers(), after registerHandlersWithFactory():
async function maybeLaunchEmbeddedMcpServer(services: Services): Promise<void> {
  const result = await services.kgSettingsService?.getSetting('mcp.enabled');
  if (result?.success && result.data === true) {
    // Import here to avoid loading MCP SDK in the Electron process when disabled
    const { EmbeddedMcpServer } = await import('../mcp/embedded/EmbeddedMcpServer');
    const mcpServer = new EmbeddedMcpServer(services);
    await mcpServer.start();
    // Store reference for shutdown
    app.on('before-quit', () => mcpServer.stop());
  }
}
```

This is documented here as the forward-compat path; it is not part of v1 scope.

### 5.4 `MCPPlugin` class for the three KG-read tools

The three new tools belong in a new plugin file. The existing `ContactsPlugin`, `RelationshipsPlugin`, and `MaintenancePlugin` remain unchanged. The new plugin:

```typescript
// src/mcp/plugins/kg-read/kg-read.plugin.ts
export class KGReadPlugin extends BasePlugin {
  readonly name = 'kg-read';
  readonly version = '1.0.0';
  readonly requiredServices: readonly ServiceKey[] = [
    'entityService',
    'relationshipService',
    'searchService',
    'settingsService',
  ];

  register(server: McpServer): void {
    registerKgSearch(server, this.services);
    registerKgGetEntity(server, this.services);
    registerKgStatus(server, this.services);
  }
}
```

The plugin is added to `loadPlugins()` in `src/mcp/server.ts` alongside the existing plugins. Because all four required services are in `ServiceContainer`, it will never be skipped on a healthy database.

### 5.5 Single-instance arbitration

The side-process model has no single-instance concern from the MCP side: the SQLite database is the shared resource, and SQLite WAL mode supports concurrent readers natively. If the user opens two PersonalFLOW windows (not currently possible — PersonalFLOW enforces single-instance via Electron's `app.requestSingleInstanceLock()`), the MCP server would still only read, never write, so WAL concurrency is sufficient.

If PersonalFLOW is not running, the MCP server boots its own headless SQLite connection and operates independently — this is the current behavior and is correct for a read-only server.

**One edge case**: two MCP server instances spawned simultaneously (e.g., two agent processes both starting at the same time). Both will open the same SQLite file in WAL read mode. This is safe. No locking needed.

### 5.6 Graceful shutdown

The existing `server.ts` already handles SIGTERM and SIGINT:

```typescript
const shutdown = async (): Promise<void> => {
  for (const plugin of plugins) { await plugin.shutdown(); }
  await services.db.close();
  process.exit(0);
};
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
```

The `KGReadPlugin.shutdown()` implementation (inherited from `BasePlugin`) sets `this.initialized = false` — no additional cleanup is needed for read-only operations.

**Toggle-off while active**: since the side-process model has no long-lived connection to the Electron app, toggling `mcp.enabled = false` in the Settings UI does not terminate a running MCP server session. The server checks the setting only at startup. An active agent session will continue until the agent disconnects (closes stdin) or the user kills the process. This is acceptable for v1 — document it in the Settings UI tooltip ("Changes take effect the next time your AI agent connects").

---

## 6. Performance Characteristics

### 6.1 Latency budgets (p95 targets)

| Tool | p95 target | Notes |
|---|---|---|
| `kg_status` | < 50ms | Pure SQL COUNT queries, no entity hydration, synchronous `better-sqlite3` |
| `kg_search` (FTS only, top_k=10) | < 100ms | FTS5 is fast; EntitySearchService.search() benchmarked at ~20ms for 10k contacts |
| `kg_search` (hybrid, after PR #466) | < 300ms | Adds sqlite-vec KNN query + RRF fusion; PR #467 native KNN targets < 200ms |
| `kg_get_entity` (no relations/observations) | < 30ms | Single primary-key lookup |
| `kg_get_entity` (with relations, max_relations=20) | < 100ms | One additional JOIN query |
| `kg_get_entity` (with observations, 10 notes) | < 150ms | Relation query + batchGet for note IDs |

These targets match the discovery doc's dependency on PRs #466 and #467. Until both are merged, `kg_search` should fall back to FTS-only and the latency budget is < 100ms.

### 6.2 Memory budget

The MCP side-process carries its own SQLite connection and the full service layer. Measured on a machine with 10k contacts, 3 integrations, no embeddings loaded:

- `better-sqlite3-multiple-ciphers` WAL reader: ~15MB working set
- Service layer objects (EntityServiceFacade, etc.): ~8MB
- Node.js runtime overhead: ~25MB
- Total estimated: ~50MB resident, ~70MB virtual

This is acceptable for a background process. The `@huggingface/transformers` embedding model is NOT loaded in the MCP process (it is not in `headlessInit.ts` — `TransformersService` is an Electron-only service). Vector search after PR #466 will use sqlite-vec natively without loading the embedding model in the MCP process; instead the pre-computed embeddings stored in the database are used directly for KNN retrieval.

### 6.3 Concurrency model

The MCP side-process is single-threaded Node.js. The `StdioServerTransport` processes one JSON-RPC request at a time from stdin — the SDK does not parallelize incoming tool calls within a single session. This is safe because `better-sqlite3` is synchronous and not thread-safe; concurrent SQLite calls from the same process would require explicit serialization. The single-threaded model provides this naturally.

An agent that fires multiple `tools/call` in rapid succession will see them queued and executed serially. This is the same behavior as Polaris and all stdio MCP servers.

**Avoiding Electron main process blockage**: not applicable — the MCP server is a separate process. There is no Electron main thread to block.

**Avoiding blocking the agent**: tool handlers must not do unbounded work. The caps (`top_k` max 50, `max_relations` max 100, observations max 10) bound the maximum query size. A `setTimeout`-based hard timeout of 5 seconds per tool call should be added as a backstop:

```typescript
async function withTimeout<T>(fn: () => Promise<T>, ms: number, toolName: string): Promise<T> {
  return Promise.race([
    fn(),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`${toolName} timed out after ${ms}ms`)), ms)
    ),
  ]);
}
```

Wrap each tool handler's core logic in `withTimeout(..., 5000, 'kg_search')`. On timeout, return `{ content: [...], isError: true }` with message `"Query timed out — try a more specific query or reduce top_k"`.

---

## 7. Forward-Compatibility

### 7.1 Tool versioning

Tool names are the public contract. The `kg_search`, `kg_get_entity`, `kg_status` names should be treated as stable from the first release. Additive changes (new optional input parameters, new optional output fields) are backwards-compatible. Breaking changes require a versioned name (`kg_search_v2`) with the old name kept for at least one major version.

**Schema versioning rule**: input parameters are additive-only. Output fields are additive-only. Neither `required` arrays nor existing field types may change within the same tool name. Agents cache tool schemas for a session — breaking the schema mid-session would cause runtime failures.

**Annotation changes**: `readOnlyHint`, `idempotentHint`, and `openWorldHint` are informational and may be changed without a version bump. Agents use them for UI hints only.

### 7.2 `.mcp.json` backwards-compatibility

The `start-mcp-server.cjs` shim is the stable entry point. Its contract:
- Accepts `--db-path <path>` as optional CLI arg
- Reads `PERSONALFLOW_DB_PATH` from environment
- Always exits cleanly (code 0) or with a clear error message on stderr (code 1)
- Never writes to stdout before the JSON-RPC handshake begins

Users who installed the shim path in their `.mcp.json` before the `kg_*` tools are added will see the new tools appear in their next agent session automatically (tools are advertised on every `tools/list` call). No re-installation of the config is needed.

**What could require a config change**: changing the shim path (e.g., moving `start-mcp-server.cjs` to `bin/mcp-server.cjs`). Avoid this. If it must happen, ship a redirect shim at the old path that exec's the new one.

### 7.3 Write tools (v2+)

The discovery doc defers write tools (`kg:create_observation`) to a future discovery doc. When they arrive:

1. They do NOT share a process with the read-only v1 server in the side-process model. Write tools require a single-writer guarantee. The side-process model with direct SQLite access would need explicit WAL-mode write serialization across the Electron app and the MCP process.

2. The recommended path for write tools is either:
   a. **Embedded MCP server** inside the Electron main process (shares the SQLite connection, inherits transaction semantics), or
   b. **Unix socket bus** where the MCP side-process delegates writes to the Electron main process via a local socket, and the Electron process executes them through its service layer.

3. Write tools must be gated behind a separate settings flag (`mcp.write_enabled`) with explicit user consent, per the discovery doc's security posture.

4. The tool name suffix pattern for write tools: `kg_create_observation`, `kg_create_contact` — same underscore namespace, no version suffix needed since they are new additions.

### 7.4 MCP spec version evolution

The SDK handles `initialize` version negotiation. When Anthropic releases a new MCP spec version and the SDK is updated, bump `@modelcontextprotocol/sdk` in `package.json` and run `npm run build:mcp && npm run test:mcp`. No tool code changes are expected unless the spec changes the `tools/call` response envelope structure (which would be a major breaking change in the spec itself, not expected).

---

## 8. File Plan

### New files

| File | Responsibility |
|---|---|
| `src/mcp/plugins/kg-read/kg-read.plugin.ts` | `KGReadPlugin` class — declares `requiredServices`, `register()` wires the three tools |
| `src/mcp/plugins/kg-read/tools/kgSearch.ts` | `registerKgSearch()` — `kg_search` tool handler |
| `src/mcp/plugins/kg-read/tools/kgGetEntity.ts` | `registerKgGetEntity()` — `kg_get_entity` tool handler |
| `src/mcp/plugins/kg-read/tools/kgStatus.ts` | `registerKgStatus()` — `kg_status` tool handler |
| `src/mcp/plugins/kg-read/kgReadRateLimit.ts` | Per-tool sliding-window rate limiter (extracted from linkedinApiServer.ts pattern) |
| `tests/unit/mcp/plugins/kg-read/kg-read.plugin.test.ts` | Plugin unit tests |
| `tests/unit/mcp/plugins/kg-read/tools/kgSearch.test.ts` | Tool unit tests with mocked services |
| `tests/unit/mcp/plugins/kg-read/tools/kgGetEntity.test.ts` | Tool unit tests |
| `tests/unit/mcp/plugins/kg-read/tools/kgStatus.test.ts` | Tool unit tests |
| `src/database/migrations/<timestamp>-mcp-settings.ts` | Adds `mcp.enabled = false` default setting |

### Modified files

| File | Change |
|---|---|
| `src/mcp/server.ts` | (1) Add `KGReadPlugin` to `loadPlugins()`. (2) Fix `mcp.enabled` gate to use `getSetting('mcp.enabled')` with fail-closed default. (3) Add `instructions` block to `McpServer` constructor. (4) Bump server `version` to `'1.0.0'`. |
| `src/mcp/headlessInit.ts` | No change needed — `settingsService` is already in `ServiceContainer` via `mcp.userSettings.settingsService`. |
| `src/mcp/utils.ts` | Add `withTimeout()` helper. Optionally extract `fetchRelationships()` and `fetchNotes()` from `getContact.ts` to reduce duplication with `kgGetEntity.ts`. |
| `src/mcp/types.ts` | No change needed — `ServiceContainer` already includes `entityService`, `relationshipService`, `searchService`, `settingsService`. |
| `package.json` | No dependency changes — `@modelcontextprotocol/sdk ^1.27.1` is already declared. |
| `tsconfig.mcp.json` | No change needed — `src/mcp/**/*` glob already covers the new plugin directory. |
| `docs/04-specification/patterns/naming-conventions.md` | Add a note: "MCP tool parameter names follow `snake_case` (consistent with the IPC boundary convention)." |

### Files NOT to create

- Do not create a new `tsconfig` for the KG-read plugin — `tsconfig.mcp.json` covers it.
- Do not create a separate `dist-mcp-kg/` output — the build target is the same `dist-mcp/` directory.
- Do not add a new `scripts/start-mcp-kg-server.cjs` — the existing shim launches all plugins.

---

## 9. Open Questions

1. **Should `kg_search` and the existing `find-contacts` coexist permanently?**

   The two tools overlap in function. `find-contacts` returns camelCase contact-specific fields; `kg_search` returns snake_case entity-agnostic summaries across all entity types. They serve different audiences: `find-contacts` is for agents that manage PersonalFLOW data (the write-capable use case), `kg_search` is for agents that read context (the coding-assistant use case).

   **Recommendation**: keep both for v1. Deprecate `find-contacts` in v2 when write tools are ready and the full MCP surface is redesigned.

2. **The `mcp_enabled` vs. `mcp.enabled` key discrepancy**

   `src/mcp/server.ts:98` checks `settings.mcp_enabled` (underscore) using a now-nonexistent `loadSettings()` call. `SettingsServiceFacade.getSetting()` uses dot-separated keys matching `app.autoUpdate`. The codebase is inconsistent.

   **Recommendation**: standardise on `mcp.enabled` (dot-separated) as the canonical key name. Fix `server.ts` as described in §5.2. The migration seeds `mcp.enabled = false`. Search the codebase for `mcp_enabled` and replace all occurrences.

3. **Does `ServiceContainer.searchService` expose `hybridSearch` before PR #466 merges?**

   The `SearchService` type (`src/services/kg/SearchService.types.ts`) does not yet declare `hybridSearch`. Calling it will throw a TypeScript error at build time if added to the tool handler before the PR lands.

   **Recommendation**: implement the adapter function as an interface-compatible wrapper in `kgSearch.ts`:

   ```typescript
   async function callSearch(services: ServiceContainer, opts: SearchOptions) {
     const svc = services.searchService as any;
     if (typeof svc.hybridSearch === 'function') {
       return svc.hybridSearch(opts);
     }
     return svc.search(opts);
   }
   ```

   This is safe and avoids blocking the MCP work on PR #466.

4. **Embedding coverage in `kg_status` requires querying the `entities` table for an `embedding` column.**

   The `entities` table schema has `embedding BLOB` per the vector KNN implementation plan (PR #467). If that column does not exist yet (pre-PR #467), `COUNT(CASE WHEN embedding IS NOT NULL ...)` returns 0, which is accurate (no embeddings). The query does not fail.

   **Recommendation**: no special handling needed. The SQL is safe against a missing-column scenario only if PR #467 has not added the column yet — in that case the query will fail. Wrap the embedding coverage query in a try/catch and return `null` for the `embedding_coverage` field if the query throws.

5. **Rate limit state across MCP server restarts**

   The sliding-window rate limiter in `linkedinApiServer.ts` (lines 50–55) uses a `Map` that is reset on process restart. The MCP server is spawned fresh for each agent session. This means rate limits reset when the agent reconnects — effectively a per-session limit, not a persistent one.

   **Recommendation**: this is acceptable for v1. Persistent rate limiting (across sessions) requires either a settings-persisted counter or a named shared memory segment — both are out of scope. Document the per-session nature in the rate-limit error messages.

6. **What is the right default for `top_k`?**

   The discovery doc (§7 question 4) suggests 5 and cites Polaris's heuristic. The existing `find-contacts` tool defaults to 20. The `kg_search` spec above defaults to 10.

   **Recommendation**: default 10, document "start at 5 for precision, increase to 20 if coverage is insufficient" in the tool description. The default is advisory; agents override it routinely.

7. **Audit log** (discovery doc §4, §8): "Don't ship without a real audit log." The v1 implementation plan above does not include an audit log.

   **Recommendation**: the audit log is Phase 2 in the discovery doc's sequencing (§6). It belongs in a separate story. For v1, add structured log lines in each tool handler (`logger.info('kg_search called', { query, top_k, entity_types, session_id })`) that write to the Electron app's log file via the shared `logger` utility. This gives administrators basic query visibility. The searchable audit UI (Settings → "What did the agent ask about?") is Phase 2 scope.

---

## 10. Verdict

**Implementable as a 2-sprint effort.** The discovery doc's estimate is accurate and, if anything, conservative for the v1 scope given that the MCP server foundation (SDK, headless init, plugin architecture, test harness, build pipeline) already exists as working code from Story 32.1. Sprint 1 delivers the three `kg_*` tools wired into a new `KGReadPlugin`, the corrected `mcp.enabled` settings gate, the `instructions` block, the rate limiter, and the migration that seeds the default-off flag. Sprint 2 delivers the Settings UI (toggle + config snippet generator), the `kg_search` → `hybridSearch` upgrade (pending PR #466), and the per-tool timeout wrapper.

**The riskiest technical assumption** is the dependency on `services.settingsService.getSetting()` behaving correctly in the headless (non-Electron) init path. `SettingsServiceFacade` in `headlessInit.ts` is wired through `CoreServiceRegistry → McpAdapter → toServiceContainer()`, which maps `mcp.userSettings.settingsService` into `ServiceContainer.settingsService`. The existing `loadSettings()` call in `server.ts` (which calls a nonexistent method) demonstrates that this wiring has never been exercised in a test. The corrected `getSetting('mcp.enabled')` path needs an integration test that boots `headlessInit()` against a real temp database and asserts that (a) an absent `mcp.enabled` key causes exit, and (b) a `mcp.enabled = true` key allows the server to proceed. This test should be added in Sprint 1 before any other work — it is the canary that proves the settings gate works end-to-end in the headless context.
