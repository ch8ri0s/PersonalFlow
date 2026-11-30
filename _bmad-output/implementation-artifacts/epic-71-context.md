# Epic 71 Context: Each Assistant Has Its Own Permissions, and I See What It Did

<!-- Compiled from planning artifacts. Edit freely. Regenerate with compile-epic-context if planning docs change. -->

## Goal

Give every AI assistant host that connects through the Agent Surface (MCP, via the stdio proxy to the ledger in Electron main) its own consent grant, and make everything it does visible. A new host waits, disabled, until the user enables it; revoking one leaves the others working; grant changes apply on the next call with no restart. Every dispatcher call, completed or refused, is recorded without copying contact data and is readable in plain language in Agent Activity. Runaway hosts are rate-limited and capped, and the first call of each session raises a non-blocking notice. The audit record (71.2) and the per-host grants and call-time gate (71.3) are done; the remaining stories add the settings host matrix, the Activity panel, the limiter and the notice.

## Stories

- Story 71.2: Every agent action is recorded with who, what and the outcome (done)
- Story 71.3: Approve each agent the first time it connects (done)
- Story 71.4: Revoke a single agent without breaking the others
- Story 71.6: Review agent activity in plain language
- Story 71.8: Runaway agents are stopped, and sessions expire
- Story 71.9: A host's first call in a session raises a notice
- (71.1, 71.5, 71.7 retired: identity is the self-asserted `--host`; connected-hosts view moves to 82.1; undo moves to 79.1)

## Requirements & Constraints

- **Per-host consent:** enable, configure and revoke each host on its own. Fresh install: no host enabled, `mcp_enabled` off. Enabled-host defaults: read on, write tools `propose`, `remove-relation` off (user decision 2026-11-20), Direct never a default, merge line off, redaction of email, phone, notes and observations, Summaries Only off.
- **Unknown host:** gets a disabled pending grant; calls return `HOST_NOT_ENABLED`. No blocking approval prompt anywhere. Pending hosts must be enableable from the UI (open gap owned by 71.4).
- **Revoke:** the next call fails `CONSENT_REVOKED`; the ledger sends `notify` to that host's sessions; the host's own config (snippet, Bundle, Skill) is untouched; other hosts keep working.
- **No upgrade path (user decision 2026-11-20):** the app is green field. There is no "Unnamed host (before upgrade)" grant and no migration of `mcp_allow_*` values, so 71.4's one-time rename/split prompt has nothing to act on. The `legacy-unnamed` grant exists only once agent access is turned on, and it stores no display name: render its label from an i18n key. `mcp_allow_*` is retired; nothing may read it.
- **Audit record (one per call):** `{ at, host_id, session_id, profile, tool, outcome, reason, entity_ids_returned, params_hash }`, never raw params or PII; sentinel values in every string param must never reach an audit entry. `outcome` is `succeeded | refused | failed`; `reason` is null on success, otherwise a member of one closed union in a constants module (agent error codes plus `queue_full`, `session_ceiling`, `invalid`, `tool_error`, `internal_error`). Refusals coalesce in 10 s windows keyed by `(host, reason)`; a refused call shows in Agent Activity within 1 s. Legacy `integration: 'mcp'` rows read as "before upgrade"; the user's own `consent_change` rows for `mcp_*` settings are not agent calls.
- **Rate limits (71.8):** 60 read / 20 write calls per minute per host, in one constants module, one budget shared by all of a host's sessions. Ceilings, also carried per host: 500 distinct entities returned, 2 MB response bytes, 50 traversals. Excess returns `RATE_LIMITED` with retry-after, or reason `session_ceiling`. Reconnecting resets nothing. `propose-batch` counts as one write. Heavy tools (`find-duplicates`, `find-path`, `crm-summary`, `gap-analysis`) are bound by the ceilings. The limiter fails closed if its store throws; hits are audited at most once per window; successful calls produce no limiter entry.
- **Retention (71.6):** default 90 days, adjustable within 30–365 (out of range refused, previous value kept). `cleanupOldEntries` must run at startup and daily (it has no caller today).
- **Agent Activity (71.6):** plain-language sentences per tool and outcome from translation keys; entity names resolved at render time from `entity_ids_returned`; deleted or merged-away entities show "no longer exists"; weekly local counter (questions answered, proposals made, whether a cloud host was enabled), computed locally with no telemetry.
- **Notice (71.9):** native, non-blocking, names the host, links to Agent Activity, works with the window closed, never delays the call; fires for enabled and pending hosts.
- **UI rules:** every string via `useTranslation()` with en/fr parity; `DialogDescription` on dialogs; `aria-label` on icon-only buttons; colour never the only indicator; rows keyed on entry id; paging keeps `check:components` within limits.

## Technical Decisions

- **Dispatcher pipeline (single site, Electron main):** Zod validation → rate limit → consent gate → tool → response filter → audit. The limiter sits before the gate and is keyed by `(host_id, session_id)` with per-host budgets. The dispatcher does not broadcast; services emit through `GraphChangePort`.
- **Gate order:** `mcp_enabled` → host grant → tool mode → declared profile (full/slim), per call, from an in-memory cache that every grant or lifecycle write invalidates. `tools/list` always returns the profile's full catalog; an off tool returns `TOOL_OFF`, a tool outside the profile `NOT_AVAILABLE_TO_HOSTS`.
- **Grant storage:** one `Consent` entity per host under `IntegrationType` `agent_host` (`host_id` is a property), plus the `agent_host_grants` satellite (per-tool mode, merge line, `redacted_fields`, `summaries_only`). `AgentHostGrantService` is the single writer, reached from the consent settings handler; the gate is the reader. Every settings change (71.4, and revoke from 71.6) must go through that path and is audited as `consent_change`. `getAllConsents` keeps `agent_host` out of the Privacy panel's integration list.
- **Write modes:** per-tool `off` / `propose` / `direct`. Direct stays shown as "not yet available" until 79.2, and when it arrives it applies only to `add-note` and `record-interaction` on an existing in-scope contact; merge is a separate grant line (off or propose) and never direct.
- **Audit writes:** only the ledger writes audit rows (single DB writer); the proxy never does. Rows go through `AuditLogService` as `event_type: 'data_access'` with `metadata_json.action: 'agent_call'`; the `AuditEventType` union does not change. `params_hash` is an HMAC-SHA-256 over canonical params with a per-install key in `safeStorage`, never exported.
- **Identity:** `host_id` comes from `--host` in `hello` and is self-asserted (accepted limit). The ledger mints `session_id`; one session is one proxy connection.
- **Response filter:** text authored by another host is attributed generically ("another assistant"); other hosts' provenance is stripped. Agent Activity must not leak one host's data to another.

## UX & Interaction Patterns

- **AI Agent Access panel (host matrix, ships with 69.9):** one row per known host with enable/revoke, per-tool mode (Off / Propose; Direct disabled), merge line (Off / Propose), redacted fields and Summaries Only. Pending hosts show **Enable** and **Ignore**. Changes apply on the host's next call.
- **Agent Activity:** newest-first sentences ("Claude Code read 12 contacts matching a search", "Codex was refused: this tool is off"), filter chips by host and outcome in `AuditLogView`'s visual language, a "what did the agent see" detail, the weekly counter in the header and an inline "revoke this host". "Undo this session" is added later by 79.1.
- **Tray and notice:** while `mcp_enabled` is on, closing the window keeps the app alive with a minimal tray (open, Agent Activity, quit); the notice deep-links to Agent Activity.

## Cross-Story Dependencies

- 71.2 and 71.3 shipped with 70.2; the first served read (70.5) is done, which unblocks 71.4, 71.6, 71.8 and 71.9 (parallel).
- 71.4 ships with 69.9 (panel host) and owns the open follow-ups on enabling pending/revoked hosts and on revoking a pending host; the Sensitive toggle belongs to 72.1. 71.6 shares the grant-update audit decoding follow-up with 71.4.
- 71.8 owns the ceilings for the heavy tools and the per-host share of agent call slots; it plugs into the reason seam 71.2 left (`session_ceiling`, `RATE_LIMITED`). 70.4 owns `queue_full`; 70.6 owns the tray.
- 72.4 (redaction, Summaries Only) and Epic 77 write tools build on 71.3's grants. 79.1 adds undo to 71.6's panel; 79.2 enables Direct in 71.4's matrix; 82.1 builds on 71.4 for installed-host detection.
