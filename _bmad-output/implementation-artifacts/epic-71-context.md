# Epic 71 Context: Each Assistant Has Its Own Permissions, and I See What It Did

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give every AI assistant host that connects through the Agent Surface (MCP, via the stdio proxy to the ledger in Electron main) its own consent grant, and make everything it does visible. A new host waits, disabled, until the user enables it; revoking one leaves the others working; grant changes apply on the next call with no restart. Every dispatcher call, completed or refused, is recorded without copying contact data and is readable in plain language in Agent Activity. Runaway hosts are rate-limited and capped, and the first call of each session raises a non-blocking notice. The audit record (71.2), the per-host grants and call-time gate (71.3) and the settings host matrix (71.4) are done; the remaining stories are the Activity panel (71.6, current), the limiter (71.8) and the notice (71.9).

## Stories

- Story 71.2: Every agent action is recorded with who, what and the outcome (done)
- Story 71.3: Approve each agent the first time it connects (done)
- Story 71.4: Revoke a single agent without breaking the others (done)
- Story 71.6: Review agent activity in plain language
- Story 71.8: Runaway agents are stopped, and sessions expire
- Story 71.9: A host's first call in a session raises a notice
- (71.1, 71.5, 71.7 retired: identity is the self-asserted `--host`; connected-hosts view moves to 82.1; undo moves to 79.1)

## Requirements & Constraints

- **Agent Activity (71.6):** calls listed newest first as plain sentences from translation keys per tool and outcome ("Claude Code read 12 contacts matching a search", "Codex was refused: this tool is off"); entity names resolved at render time from `entity_ids_returned`, never stored; filter chips by host and outcome. Selecting a call shows "what did the agent see" (the returned entities); a deleted or merged-away entity shows "no longer exists". Header shows a weekly local counter: questions answered, proposals made, whether a cloud host was enabled. Computed locally from audit rows only: no telemetry. Inline "revoke this host" revokes it so its next call fails `CONSENT_REVOKED`.
- **Retention (71.6):** default 90 days, adjustable within 30–365; an out-of-range value is refused and the previous value kept. The setting replaces the hard-coded 90-day default in `AuditLogService`. `cleanupOldEntries` must run at startup and daily (it has no caller today).
- **Refusal visibility:** a refused call shows in Agent Activity within 1 s.
- **Legacy rows:** audit rows with `integration: 'mcp'` read as "before upgrade"; the user's own `consent_change` rows for `mcp_*` settings are not agent calls.
- **Audit record (one per call, from 71.2):** `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }`, never raw params or PII. `outcome` is `succeeded | refused | failed`; `reason` is null on success, otherwise one closed union in a constants module (agent error codes plus `queue_full`, `session_ceiling`, `invalid`, `tool_error`, `internal_error`). Refusals coalesce in 10 s windows keyed by `(host, reason)`, so one row may stand for several calls.
- **Rate limits (71.8):** 60 read / 20 write calls per minute per host, one budget shared by all its sessions; ceilings per host of 500 distinct entities, 2 MB response bytes, 50 traversals. Excess returns `RATE_LIMITED` with retry-after, or reason `session_ceiling`; reconnecting resets nothing; `propose-batch` is one write; heavy tools (`find-duplicates`, `find-path`, `crm-summary`, `gap-analysis`) are bound by the ceilings; fail closed if the store throws; hits audited at most once per window; successes produce no limiter entry.
- **Notice (71.9):** native, non-blocking, names the host, links to Agent Activity, works with the window closed, never delays the call; fires for enabled and pending hosts.
- **Green field (user decision 2026-11-20):** no upgrade migration; `legacy-unnamed` stores no display name, so render its label from an i18n key. `mcp_allow_*` is retired; nothing may read it.
- **UI rules:** every string via `useTranslation()` with en/fr sentence parity; `DialogDescription` on dialogs; `aria-label` on icon-only buttons; colour never the only indicator; rows keyed on the audit entry id; paging keeps `check:components` within limits.

## Technical Decisions

- **Dispatcher pipeline (single site, Electron main):** Zod validation → rate limit → consent gate → tool → response filter → audit. Only the ledger writes audit rows; the proxy never does.
- **Audit storage:** rows go through `AuditLogService` as `event_type: 'data_access'` with `metadata_json.action: 'agent_call'`; the `AuditEventType` union does not change. `params_hash` is an HMAC-SHA-256 with a per-install key in `safeStorage`, never exported or shown.
- **Grant storage and writes:** one `Consent` entity per host (`IntegrationType` `agent_host`, `host_id` property) plus the `agent_host_grants` satellite. `AgentHostGrantService` is the single writer, reached from the consent settings handler; the gate (in-memory cache invalidated on every write) is the reader. Revoke from Agent Activity must reuse the 71.4 path: `kg:privacy:revokeConsent` → `AgentHostGrantService`, after which the handler calls the ledger's `revokeHost(host_id)` so live sessions get `notify`; re-enable clears the sessions' revoked flag. Every change is audited as `consent_change`. Hosts are listed through `kg:privacy:listAgentHostGrants`. Ignore on a pending host is a revoke (Olivier, 2026-11-25).
- **Consent audit decoding:** `update` is a known consent audit action, but the decoded shape is `{ action, scopes }` and drops `host_id`; a reader that must say which host changed what needs to add `hostId` (and possibly changed field names) to the decoded shape.
- **Identity:** `host_id` comes from `--host` in `hello` and is self-asserted (accepted limit). The ledger mints `session_id`; one session is one proxy connection.
- **Response filter:** text authored by another host is attributed generically ("another assistant") and other hosts' provenance is stripped; Agent Activity must not leak one host's data to another. Sensitive entities never reach any host.
- **Known `entity_ids_returned` gaps:** only `find-contacts` is tested against a real tool payload (others use hand-copied fixtures); `get-contact` returns notes, emails and phones without their entity ids, so only the contact and related contacts are recorded.

## UX & Interaction Patterns

- **Agent Activity panel:** reuse `AuditLogView`'s visual language for the list and filter chips; detail pane for "what did the agent see"; weekly counter in the header; inline "revoke this host"; retention control within bounds. "Undo this session" is added later by 79.1, so leave room for a per-session action.
- **Host matrix (done, 71.4):** `AgentHostMatrix` in settings lists every host with state labels (enabled, pending, revoked), Enable/Revoke, Ignore on pending, per-tool mode (Off / Propose; Direct shown as not yet available until 79.2), merge line, redacted fields and Summaries Only.
- **Tray and notice:** while `mcp_enabled` is on, closing the window keeps the app alive with a minimal tray (open, Agent Activity, quit); the notice deep-links to Agent Activity, so the panel needs a routable entry point.

## Cross-Story Dependencies

- 71.6 builds on 71.2's audit rows and 71.4's revoke path and host list; 71.8 and 71.9 are independent of it and can run in parallel.
- Open deferred items 71.6 is the natural owner for: add `hostId` to the decoded consent audit shape (DW-342); test a failed audit on the pending-host revoke/Ignore path (DW-341); one seeded-DB `entity_ids_returned` case per read tool; decide whether `get-contact` exposes note/email/phone ids (shared with 72.4); a reset action and notice for a malformed params-hash key (shared with 82.x).
- 71.8 plugs into the reason seam 71.2 left (`session_ceiling`, `RATE_LIMITED`); 70.4 owns `queue_full`; 70.6 owns the tray. 79.1 adds undo to 71.6's panel; 79.2 enables Direct in the matrix; 82.1 builds on 71.4 for installed-host detection.
