# ADR-0065: The `pflow` CLI is an in-process client of the agent tool catalog

**Status:** Accepted
**Date:** 2026-11-30
**PR:** #1123

## Context

`pflow` booted `headlessInit` and called the raw services directly. It therefore skipped every gate the headless MCP server applies: the `mcp_enabled` switch, the per-host grant, the agent read scope and id check, the response filter, the audit log and the AD-2 writer-lock check. With agent access switched off, anything with a shell could still read private and system entities, with no audit trace.

## Decision

Each `pflow` command is a thin mapping onto an agent catalog tool (`search-graph`, `add-contact`, `add-note`, `get-network`, `crm-summary`), called over an in-process MCP client as host `legacy-unnamed`. `serverSetup` gains `setupCatalogTools` (audit → `mcp_enabled` → catalog), run by both the headless server and the CLI, so no gate logic lives under `src/cli`. A boundary test forbids files under `src/cli/commands/` from referencing raw services or `ServiceContainer`. CLI errors carry the typed agent code (exit 1); internal failures exit 2.

## Consequences

- One gate implementation serves every agent-facing surface; new gates apply to the CLI automatically.
- `pflow` output and input change: `data` is the tool result, `search` is capped at 25, `network` allows depth 1–2 only, `--force` maps to `duplicate_handling: 'create_anyway'`.
- Writes are refused `TOOL_OFF` while the app holds the writer lock.
- `pflow` still opens the database itself through `headlessInit`. Story 70.8 must move it to a ledger client (DW-369), which needs a named CLI host id and a descriptor-discovery decision.

## Alternatives considered

Re-implementing the gates inside `src/cli` was rejected because the logic would drift from the headless server. Moving `pflow` straight onto the app ledger was deferred as out of scope (DW-369).
