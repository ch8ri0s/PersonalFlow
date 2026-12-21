# Handover to the parent-spine Update run (AD-21..AD-27)

Date: 2026-10-03. Source: a concurrent bmad-architecture run on the same PRD (`prds/prd-PersonalFlow-2026-09-08`), halted before distill when the parallel Update to `architecture.md` was discovered. No spine was written. `architecture.md` and ADR-013 were not touched. Full record: `.memlog.md` in this folder.

Olivier ruled that the parallel run is authoritative. Only one of its decisions changes.

## Change requested

**Agent Interactions (PRD Q3, FR-6). This overrides root memlog line 39 and the matching AD text.**

- Interaction content (channel, topic, next step) is an **observation**: `observation_type: 'interaction'`, observer `agent:<host_id>`. It is embedded like other observations. This follows the macOS broker precedent, where `log_interaction` already writes an observation (`startMacosExtensionBridge` in `src/main/index.ts`).
- The same write records a `contact_interactions` **signal row**: `source: 'agent:<host_id>'`, `source_ref` = the observation id. `last_interaction_at` and edge weight therefore keep a single source.
- `contact_interactions` stays metadata-only. Drop the planned `topic` / `next_step` columns and their exemption from that invariant (root memlog line 53), and remove them from the single Cut-1 migration (line 62).
- Redaction and Sensitive scope apply to these observations like any other.
- Open risk: agent verbosity could degrade semantic search. Revisit when the FR-17 golden prompts run. If brief-me or search precision drops, restrict embedding to non-agent observations or cap them per contact.
- The PRD glossary entry "Interaction" ("stored in the existing contact interactions table") belongs in `architecture-overrides-2026-10-03.md`.

## Confirmed: no change

- **Ledger down.** The parallel run's typed `LEDGER_NOT_RUNNING` plus an explicit `start-personalflow` tool stands. Auto-start on connect was withdrawn.
- **Everything else** in AD-21..AD-27 stands, including:
  - proxy-terminated MCP with an internal wire
  - journaled direct writes
  - a single Consent entity per host
  - query-time `AgentReadScope`
  - dismiss-only chat review
  - `full | slim` profiles

## Verified facts from this run (reuse if useful)

- mcpb manifest v0.3 (2025-12-02): a `binary` server must be self-contained in the bundle. Pointing `command` at the installed app is not documented, so the `.mcpb` must carry the proxy as a `node` server.
- Claude Desktop ignores `notifications/tools/list_changed` (claudeissues #50339). Claude Code honours it from 2.1.0, but not within the same turn.
- The lockfile pins `@modelcontextprotocol/sdk` 1.30.0. npm latest is 1.32.0 (2026-10-02), within the `^1.27.1` range. Electron is locked at 42.9.0.
- No `Tray` exists yet. `requestSingleInstanceLock` exists (`InitializationManager.ts:398`).
