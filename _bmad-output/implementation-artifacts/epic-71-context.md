# Epic 71 Context: Each Assistant Has Its Own Permissions, and I See What It Did

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give every AI assistant host that connects through the External Agent Surface (MCP) its own consent grant, and make everything it does visible. A new host waits, disabled, until the user enables it; revoking one host leaves the others working; grant changes apply on the next call with no restart. Every dispatcher call, completed or refused, is recorded without copying contact data, and the user can read it in plain language in Agent Activity. Runaway hosts are rate-limited and capped, and the first call of each session raises a non-blocking notice. This is what lets the user trust an assistant front-end with a private, local-first CRM.

## Stories

- Story 71.2: Every agent action is recorded with who, what and the outcome
- Story 71.3: Approve each agent the first time it connects (per-host grants and call-time gate)
- Story 71.4: Revoke a single agent without breaking the others
- Story 71.6: Review agent activity in plain language
- Story 71.8: Runaway agents are stopped, and sessions expire
- Story 71.9: A host's first call in a session raises a notice
- (71.1, 71.5, 71.7 retired 2026-10-05: host identity is the self-asserted `--host`; connected-hosts view moves to 82.1; undo moves to 79.1)

## Requirements & Constraints

- **Per-host consent:** enable, configure and revoke each host independently. Fresh install: no host enabled, `mcp_enabled` off. Enabled-host defaults: read on, write tools `propose`, Direct off (shown "not yet available" until 79.2), merge line off, redaction of email, phone, notes and observations, Summaries Only off.
- **Unknown host:** gets a disabled pending grant; its calls return `HOST_NOT_ENABLED`. There is no blocking approval prompt anywhere.
- **Revoke:** next call fails `CONSENT_REVOKED`; the ledger sends `notify` to the host's sessions; the host's own config (snippet, Bundle, Skill) is untouched.
- **Upgrade:** an install with `mcp_enabled` on gets one grant "Unnamed host (before upgrade)" bound to `legacy-unnamed`: read on, write mapped to `propose`, delete dropped. `mcp_allow_*` settings retire, and a test pins that no consent path reads them. The panel offers once to rename or split it.
- **Audit record (one per call):** `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }`, never raw params or PII. Sentinel values in every string param of every catalog tool must never appear in any audit entry.
- **`outcome`/`reason`:** one closed union in a constants module (decided 2026-11-18, Story 71.2). `outcome` is `succeeded | refused | failed`. `reason` is null on success; otherwise it is one of `AGENT_ERROR_CODES` plus `queue_full`, `session_ceiling`, `invalid`, `tool_error` and `internal_error`. Out-of-union values fail typecheck and tests.
- **Refusal visibility:** a refused call appears in Agent Activity within 1 s. Refusals are coalesced in one 10 s window keyed by `(host, reason)`, for every reason.
- **Rate limits:** 60 read / 20 write calls per minute per host, in one constants module; one budget shared by all of a host's sessions. Per-host-carried ceilings: 500 distinct entities returned, 2 MB of response bytes, 50 traversals. Excess returns `RATE_LIMITED` with retry-after (or reason `session_ceiling`). Reconnecting resets nothing. `propose-batch` counts as one write. The limiter fails closed if its store throws. Hits are audited at most once per window; successful calls produce no limiter entry.
- **Retention:** default 90 days, adjustable within 30–365 (out-of-range refused, previous value kept). `cleanupOldEntries` must run at startup and daily (it has no caller today).
- **Agent Activity:** plain-language sentences per tool and outcome from translation keys; entity names resolved at render time from `entity_ids_returned`; deleted/merged-away entities show "no longer exists"; weekly local counter (questions answered, proposals made, cloud host enabled), computed locally with no telemetry.
- **First-use notice:** native, non-blocking, names the host, links to Agent Activity, works with the window closed, and never delays the call. Fires for enabled and pending hosts.
- **UI rules:** every string via `useTranslation()` with en/fr parity; `DialogDescription` on dialogs; `aria-label` on icon-only buttons; colour never the only indicator; rows keyed on entry id; paging keeps `check:components` limits.
- **CI gates:** ≥80% diff coverage, IPC contract integrity, repository test coverage, component size limits, no new import cycles, related integration tests, mutation testing on hot paths.

## Technical Decisions

- **Dispatcher pipeline (one site, Electron main):** Zod validation → rate limit → consent gate → tool → response filter → audit. Rate limit is checked before the gate. The dispatcher does not broadcast; services emit through `GraphChangePort`.
- **Gate order:** `mcp_enabled` → host grant → tool mode → declared profile (full/slim). Checked per call against an in-memory cache invalidated by every grant or lifecycle write. `tools/list` always returns the profile's full catalog; an off tool returns `TOOL_OFF`, a tool outside the profile `NOT_AVAILABLE_TO_HOSTS`. Tool registration is a pure enumeration that reads neither services nor the gate.
- **Consent storage:** `ConsentService` owns each host's lifecycle via one `Consent` entity per host under a new `IntegrationType` `agent_host` (`host_id` as a property). Add it everywhere the union is mirrored: `DEFAULT_SCOPES`, integration manifest, `useConsent.ts` copy, IPC Zod enum. `getAllConsents` must keep `agent_host` rows out of the Privacy panel's integration list.
- **`agent_host_grants`:** new additive migration-backed satellite keyed by `host_id` (per-tool mode, merge line, `redacted_fields`, `summaries_only`), created by 71.3 with repository + repository test. Single writer: the consent settings handler; single reader: the gate. Update `consent-single-writer.test.ts` deliberately. Grant changes are audited as `consent_change`.
- **Audit writes:** only the ledger (Electron main) writes audit rows; the stdio proxy never does (single DB writer). Use `AuditLogService` with `event_type: 'data_access'` and `metadata_json.action: 'agent_call'`, so the closed `AuditEventType` union is unchanged (no new `mcp_*` event types).
- **`params_hash`:** HMAC-SHA-256 over canonical params with a per-install key in Electron `safeStorage` (via the keychain util), never exported, so exported logs can't be dictionary-matched.
- **Legacy entries:** existing `integration: 'mcp'` audit rows show as "before upgrade"; the user's own `consent_change` rows for `mcp_*` settings are not agent calls.
- **Identity:** `host_id` comes from `--host` in `hello`, is self-asserted (accepted limit), and is a member of the closed `AssistantHostId` union (incl. reserved `legacy-unnamed`). The ledger mints `session_id`; one session = one proxy connection.
- **Agent errors:** typed codes in the tool result, never an empty success: `LEDGER_NOT_RUNNING`, `MCP_DISABLED`, `HOST_NOT_ENABLED`, `CONSENT_REVOKED`, `TOOL_OFF`, `NOT_AVAILABLE_TO_HOSTS`, `RATE_LIMITED`, `PROTOCOL_MISMATCH`, `TIMEOUT`.

## UX & Interaction Patterns

- **AI Agent Access panel (host matrix, from 69.9):** one row per known host with enable/revoke, per-tool mode (Off / Propose; Direct disabled), merge line (Off / Propose), redacted fields, Summaries Only. Pending hosts show **Enable** and **Ignore**. Changes go through the consent settings handler.
- **Agent Activity:** newest-first sentence list ("Claude Code read 12 contacts matching a search", "Codex was refused: this tool is off"), filter chips by host and outcome in `AuditLogView`'s visual language, a "what did the agent see" detail, a weekly counter in the header, and an inline "revoke this host". "Undo this session" is added later by 79.1.
- **Tray:** minimal (open, Agent Activity, quit) while `mcp_enabled` keeps the app alive after the window closes; the notice deep-links to Agent Activity.

## Cross-Story Dependencies

- 71.2 and 71.3 are dispatcher stages and ship with 70.2 (along with 72.5 and 72.4). 70.1 (sessions, `notify`, `hello`) is a prerequisite.
- 71.4, 71.6, 71.8 and 71.9 follow the first served read (70.5). 71.4 ships with 69.9 (panel host); 72.1's Sensitive toggle is not part of 71.4.
- 72.4 (redaction and Summaries Only) depends on 71.3's `agent_host_grants`; 77.x write tools depend on 71.3's tool modes.
- 79.1 adds session undo to 71.6's panel; 79.2 enables the Direct mode shown disabled in 71.4; 82.1 builds on 71.4 for connected-host detection.
- 70.4 owns `queue_full` refusals and 70.1 owns failed-`hello` audit records; both feed 71.2's closed union and coalescing.
