# ADR-0071: Connect a named assistant through one IPC that grants first, then writes the host config

**Status:** Accepted
**Date:** 2026-12-09
**PR:** #1167

## Context

Story 92.3 added a single host-config writer (`registerAssistant`), and 92.4 added the assistant picker. Connecting an assistant needs three effects: a per-host read-and-propose grant (AD-25), the global `mcp_enabled` switch, and the config write. If the renderer drove these as separate IPC calls, the writer could run without a grant, and a stale renderer copy of `mcp_enabled` could later create a `legacy-unnamed` grant.

## Decision

- One handler, `kg:settings:connectAssistant` (factory, Zod, rate limit 10/min), does grant, then switch, then writer. If the grant or the switch fails, the writer does not run.
- `AgentHostGrantService.connectHost(hostId)` is the only new grant entry point. It returns `created | kept | renewed`. Every row write happens inside `grantHostConsent`'s `prepare`, so the row and the Consent commit or roll back together, and `prepare` re-reads the row to refuse a changed state.
- The `mcp_enabled` switch is turned on through the audited settings write with `createLegacyGrant: false`, so this path never creates a `legacy-unnamed` grant.
- The `agent-host-grants-single-writer` architecture test pins `connectHost` to the connect handler.
- If the writer fails after the grant, the grant stays (retry is idempotent: `kept`, writer `up_to_date`). Revoke (92.8) removes it.

## Consequences

- The writer cannot run without a grant, and retry is safe.
- Any new caller of `connectHost` must update the architecture test deliberately.
- The renderer must reload `mcp_enabled` and host grants after connect, because the Settings panel stays mounted while hidden.
- The renderer keeps its own copy of the result type, which can drift from main (DW-660, DW-900). A shared type module is needed.

## Alternatives considered

Separate IPC calls for consent and the writer were rejected because the writer could run ungranted. Rolling back the grant when the writer fails was rejected because retry is idempotent and revoke already exists.
